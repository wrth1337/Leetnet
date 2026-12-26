import assert from 'node:assert/strict';
import test from 'node:test';
import { verdict, violations, type Result, type Violation } from '../perf/evaluate';
import { knownDeviations } from '../perf/budgets';

const target = (name: string, p95Ms: number, max: number, min = max) => ({
  name, kind: 'page' as const, status: 200, bytes: 1, medianMs: 10, p95Ms, firstByteMedianMs: 5,
  queries: { min, median: max, max }, queryMsMedian: 1,
});

const calm: Result['presence'] = {
  connections: 150, accounts: 60, connectMs: 500, lists: 150, listBytes: 9_000, connectEvents: 2, disconnectEvents: 2,
  largestEventBytes: 600, onlineAfterConnect: 60, onlineAfterDisconnect: 1, rssBeforeMb: 200, rssAfterMb: 205,
};

const result = (changes: Partial<Result> = {}): Result => ({
  measuredAt: '', machine: { cores: 1, memoryGb: 1 }, node: '', targets: [target('/a', 20, 12)], assets: [], vitals: [],
  chat: { clients: 60, bursts: [] }, presence: calm, tabs: [], memory: { peakRequestsMb: 200, afterLoadMb: 200, growthMb: 0 }, queries: [], notMeasured: [], ...changes,
});
const metrics = (changes: Partial<Result>) => violations(result(changes)).map((violation) => violation.metric);

test('query counts and time are judged against the budget of the target', () => {
  assert.deepEqual(metrics({}), []);
  assert.deepEqual(metrics({ targets: [target('/a', 151, 13)] }), ['p95 ms', 'queries']);
  assert.deepEqual(metrics({ targets: [target('/', 20, 15)] }), []);
  assert.deepEqual(metrics({ targets: [target('/a', 20, 12, 11)] }), ['queries vary']);
});

test('a listed sequential scan is accepted, another table in the same query is not', () => {
  const query = (sequentialScans: string[]) => ({ text: 'SELECT g.id::text AS id, g.name, g.color, ...', count: 1, meanMs: 1, maxMs: 1, plan: '', sequentialScans });
  assert.deepEqual(metrics({ queries: [query(['group_memberships (1008 rows)'])] }), []);
  assert.deepEqual(metrics({ queries: [query(['chat_messages (42000 rows)'])] }), ['sequential scan chat_messages']);
  assert.deepEqual(metrics({ queries: [{ ...query(['group_memberships (1008 rows)']), text: 'SELECT 1' }] }), ['sequential scan group_memberships']);
});

const slow = (subject = '/a'): Violation => ({ subject, metric: 'p95 ms', noisy: true, text: 'p95 ms 151 > 150' });
const tooMany: Violation = { subject: '/a', metric: 'queries', noisy: false, text: 'queries 13 > 12' };

test('an exact violation fails in the first run', () => {
  assert.equal(verdict([[tooMany]]).status, 'failed');
});

test('a time violation fails only when it appears in two of three runs', () => {
  assert.equal(verdict([[]]).status, 'passed');
  assert.equal(verdict([[slow()]]).status, 'again');
  assert.equal(verdict([[slow()], [slow()]]).status, 'failed');
  assert.equal(verdict([[slow()], []]).status, 'again');
  assert.equal(verdict([[slow()], [], []]).status, 'passed');
  assert.equal(verdict([[slow()], [], [slow()]]).status, 'failed');
  // Different values over the budget in different runs are noise, not a repetition.
  assert.equal(verdict([[slow('/a')], [slow('/b')], []]).status, 'passed');
});

test('chat bursts count together, but only once per run', () => {
  const burst = (n: number): Violation => ({ ...slow(`chat burst ${n}`), metric: 'delivery p95 ms' });
  assert.equal(verdict([[burst(1), burst(2)]]).status, 'again');
  assert.equal(verdict([[burst(1)], [burst(4)]]).status, 'failed');
});

test('the presence wave must tell every connection the list, stay within its events and bytes, and leave nobody online', () => {
  assert.deepEqual(metrics({ presence: calm }), []);
  assert.deepEqual(metrics({ presence: { ...calm, lists: 149 } }), ['connections without the list']);
  assert.deepEqual(metrics({ presence: { ...calm, connectEvents: 4, disconnectEvents: 4 } }), ['events while connecting', 'events while disconnecting']);
  assert.deepEqual(metrics({ presence: { ...calm, largestEventBytes: 5_000 } }), ['bytes of the largest event']);
  assert.deepEqual(metrics({ presence: { ...calm, onlineAfterConnect: 55, onlineAfterDisconnect: 40 } }), ['accounts still online after disconnecting', 'accounts missing after connecting']);
  assert.deepEqual(metrics({ presence: { ...calm, rssAfterMb: 230 } }), ['RSS growth MB']);
});

const tabs = (changes: Partial<Result['tabs'][number]> = {}): Result['tabs'][number] => ({
  tabs: 150, situation: 'room', messages: 80, lost: 0, duplicated: 0, p50Ms: 10, p95Ms: 200, maxMs: 300,
  requests: 12_000, requestErrors: 0, requestsPerSecond: 600, requestsPerTabMessage: 1, cpuPercent: 50, rssMb: 200,
  generatorLagP95Ms: 1, ...changes,
});

test('time and requests are limited for the tabs that show the room, losses for all tabs', () => {
  assert.deepEqual(metrics({ tabs: [tabs()] }), []);
  assert.deepEqual(metrics({ tabs: [tabs({ p95Ms: 201, requestsPerTabMessage: 1.01 })] }), ['delivery p95 ms', 'requests per tab and message']);
  assert.deepEqual(metrics({ tabs: [tabs({ tabs: 60, p95Ms: 900 }), tabs({ situation: 'elsewhere', p95Ms: 900 })] }), []);
  assert.deepEqual(metrics({ tabs: [tabs({ tabs: 60, lost: 1 })] }), ['lost messages']);
});

test('a known deviation neither fails nor asks for another run, the same value elsewhere does', (t) => {
  knownDeviations.push({ subject: 'tabs 150 room', metrics: ['delivery p95 ms'], reason: 'Only for this test.' });
  t.after(() => void knownDeviations.pop());
  const slowRoom = violations(result({ tabs: [tabs({ p95Ms: 900 })] }));
  assert.deepEqual(verdict([slowRoom, slowRoom]), { status: 'passed', failures: [] });
  const lost = violations(result({ tabs: [tabs({ lost: 1 })] }));
  assert.equal(verdict([lost]).status, 'failed');
  assert.equal(verdict([[{ ...slow('tabs 60 room'), metric: 'delivery p95 ms' }]]).status, 'again');
});
