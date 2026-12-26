import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createReadReporter, type ReadReport } from '../../src/domain/read-reports';

const report = (messageId: string, settled: ReadReport['settled'] = () => {}): ReadReport =>
  ({ messageId, connection: 'tab', settled });
// Lets the answered request finish.
const answered = () => new Promise<void>((resolve) => setImmediate(resolve));

function setup(t: import('node:test').TestContext, saved = () => Promise.resolve(true)) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const sent: string[][] = [];
  const reporter = createReadReporter((reports) => {
    sent.push(reports.map(({ messageId }) => messageId));
    return saved();
  }, 2_000);
  return { reporter, sent };
}

test('createReadReporter: the first report goes out at once, later ones once per interval with the newest message.', async (t) => {
  const { reporter, sent } = setup(t);
  const settled: string[] = [];
  reporter.report('room:1', report('1'));
  await answered();
  for (const id of ['2', '3', '4']) reporter.report('room:1', report(id, () => settled.push(id)));
  t.mock.timers.tick(1_999);
  assert.deepEqual(sent, [['1']]);
  assert.equal(reporter.idle(), false);
  t.mock.timers.tick(1);
  await answered();
  assert.deepEqual(sent, [['1'], ['4']]);
  assert.deepEqual(settled, ['4']);
  assert.equal(reporter.idle(), true);
});

test('createReadReporter: reports of different chats go into one request.', async (t) => {
  const { reporter, sent } = setup(t);
  reporter.report('room:1', report('1'));
  await answered();
  reporter.report('room:2', report('2'));
  reporter.report('direct:3', report('3'));
  t.mock.timers.tick(2_000);
  assert.deepEqual(sent, [['1'], ['2', '3']]);
});

test('createReadReporter: only one request at a time, a failed one is told to its report.', async (t) => {
  let answer: (saved: boolean) => void = () => {};
  const { reporter, sent } = setup(t, () => new Promise<boolean>((resolve) => { answer = resolve; }));
  const settled: boolean[] = [];
  reporter.report('room:1', report('1', (saved) => settled.push(saved)));
  reporter.report('room:1', report('2'));
  t.mock.timers.tick(10_000);
  assert.deepEqual(sent, [['1']]);
  answer(false);
  await answered();
  assert.deepEqual(settled, [false]);
  // The interval since the last request has passed already.
  assert.deepEqual(sent, [['1'], ['2']]);
});

test('createReadReporter: leaving the page sends what waits.', async (t) => {
  const { reporter, sent } = setup(t);
  reporter.report('room:1', report('1'));
  await answered();
  reporter.report('room:1', report('2'));
  reporter.flush();
  assert.deepEqual(sent, [['1'], ['2']]);
  t.mock.timers.tick(5_000);
  assert.equal(sent.length, 2);
});
