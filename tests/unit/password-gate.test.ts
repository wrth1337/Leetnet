import assert from 'node:assert/strict';
import { test } from 'node:test';
import { passwordGate, withPasswordTurn } from '../../src/server/accounts/password-gate';

// Checks that finish when the test says so.
function controlled() {
  const started: string[] = [];
  const finish = new Map<string, () => void>();
  const run = (source: string, name: string, maxWaitMs?: number) => withPasswordTurn(source, () => {
    started.push(name);
    return new Promise<string>((resolve) => finish.set(name, () => resolve(name)));
  }, maxWaitMs);
  const done = async (name: string) => {
    finish.get(name)!();
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { started, run, done };
}

test('Only two checks run at once, and the waiting ones take turns by source.', async () => {
  const { started, run, done } = controlled();
  const results = [run('flood', 'f1'), run('flood', 'f2'), run('flood', 'f3'), run('flood', 'f4'), run('other', 'o1')];
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(passwordGate.concurrency, 2);
  assert.deepEqual(started, ['f1', 'f2']);

  await done('f1');
  await done('f2');
  // The single check of the other source does not stand behind the whole flood.
  assert.deepEqual(started, ['f1', 'f2', 'f3', 'o1']);
  await done('f3');
  await done('o1');
  await done('f4');
  assert.deepEqual(await Promise.all(results), ['f1', 'f2', 'f3', 'f4', 'o1']);
});

test('A check that waits too long does not run and leaves no place taken.', async () => {
  const { started, run, done } = controlled();
  const first = [run('a', 'a1'), run('a', 'a2')];
  assert.equal(await run('b', 'b1', 10), 'busy');
  await done('a1');
  await done('a2');
  const later = [run('b', 'b2'), run('b', 'b3')];
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(started, ['a1', 'a2', 'b2', 'b3']);
  await done('b2');
  await done('b3');
  await Promise.all([...first, ...later]);
});
