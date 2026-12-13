// Limits how many passwords are checked at once. scrypt runs on the threads that file access needs too, and a
// flood of logins must not occupy all of them. Waiting checks take turns by their source, so one address with
// many requests delays another by about one check only.

export const passwordGate = { concurrency: 2, maxWaiting: 200, maxWaitMs: 10_000 };

type State = { running: number; waiting: number; queues: Map<string, Array<() => void>> };

// Route handlers are bundled apart from each other, so they meet through a global registry.
const key = Symbol.for('leetnet.password-gate');
const registry = globalThis as typeof globalThis & { [key]?: State };
const state = registry[key] ??= { running: 0, waiting: 0, queues: new Map() };

// Resolves to false if the check should not run: too many are waiting already, or the turn did not come in time.
function enter(source: string, maxWaitMs: number): Promise<boolean> {
  if (state.running < passwordGate.concurrency) {
    state.running += 1;
    return Promise.resolve(true);
  }
  if (state.waiting >= passwordGate.maxWaiting) return Promise.resolve(false);
  return new Promise((resolve) => {
    const queue = state.queues.get(source) ?? [];
    state.queues.set(source, queue);
    const start = () => {
      clearTimeout(timeout);
      resolve(true);
    };
    const timeout = setTimeout(() => {
      queue.splice(queue.indexOf(start), 1);
      if (queue.length === 0) state.queues.delete(source);
      state.waiting -= 1;
      resolve(false);
    }, maxWaitMs);
    queue.push(start);
    state.waiting += 1;
  });
}

// Hands the place to the next source in turn, which then moves behind the others.
function leave() {
  const next = state.queues.entries().next().value;
  if (!next) {
    state.running -= 1;
    return;
  }
  const [source, queue] = next;
  const start = queue.shift()!;
  state.queues.delete(source);
  if (queue.length > 0) state.queues.set(source, queue);
  state.waiting -= 1;
  start();
}

export async function withPasswordTurn<T>(
  source: string, check: () => Promise<T>, maxWaitMs = passwordGate.maxWaitMs,
): Promise<T | 'busy'> {
  if (!await enter(source, maxWaitMs)) return 'busy';
  try {
    return await check();
  } finally {
    leave();
  }
}
