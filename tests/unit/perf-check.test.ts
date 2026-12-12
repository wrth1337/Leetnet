import assert from 'node:assert/strict';
import test from 'node:test';
import { verdict, violations, type Result, type Violation } from '../perf/evaluate';

const target = (name: string, p95Ms: number, max: number, min = max) => ({
  name, kind: 'page' as const, status: 200, bytes: 1, medianMs: 10, p95Ms, firstByteMedianMs: 5,
  queries: { min, median: max, max }, queryMsMedian: 1,
});

const result = (changes: Partial<Result> = {}): Result => ({
  measuredAt: '', machine: { cores: 1, memoryGb: 1 }, node: '', targets: [target('/a', 20, 12)], assets: [], vitals: [],
  chat: { clients: 60, bursts: [] }, memory: { peakRequestsMb: 200, afterLoadMb: 200, growthMb: 0 }, queries: [], notMeasured: [], ...changes,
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
