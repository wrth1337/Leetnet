// Counters of the abuse protection. They exist in this process only (Leetnet runs exactly one web process)
// and start empty after a restart. Next.js bundles its server code apart from the server entry, so both
// sides meet through a global registry instead of a module variable.
import 'server-only';
import { admitEvent, type RateLimit } from '@/domain/rate-limit';

type Counter = { events: number[]; windowMs: number };
type State = { counters: Map<string, Counter>; sweptAt: number; skewMs: number };

const key = Symbol.for('leetnet.rate-limiter');
const registry = globalThis as typeof globalThis & { [key]?: State };
const state = registry[key] ??= { counters: new Map(), sweptAt: 0, skewMs: 0 };

const sweepIntervalMs = 60 * 1000;

// Monotonic, so a corrected system clock neither lifts nor extends a block.
const now = () => performance.now() + state.skewMs;

// Forgets counters whose window has passed, so that guessed names do not pile up.
function sweep(at: number) {
  if (at - state.sweptAt < sweepIntervalMs) return;
  state.sweptAt = at;
  for (const [name, { events, windowMs }] of state.counters) {
    if (at - events.at(-1)! >= windowMs) state.counters.delete(name);
  }
}

// Counts one event under every name, or under none if one of their limits is reached.
export function takeSlots(slots: readonly (readonly [name: string, rule: RateLimit])[]): boolean {
  const at = now();
  sweep(at);
  const admitted: [string, Counter][] = [];
  for (const [name, rule] of slots) {
    const events = admitEvent(state.counters.get(name)?.events ?? [], at, rule);
    if (!events) return false;
    admitted.push([name, { events, windowMs: rule.windowMs }]);
  }
  for (const [name, counter] of admitted) state.counters.set(name, counter);
  return true;
}

// Counts one event under `name`; false if its limit is reached.
export const takeSlot = (name: string, rule: RateLimit) => takeSlots([[name, rule]]);

// Takes back the latest event, for one that turned out not to count.
export function releaseSlot(name: string) {
  const events = state.counters.get(name)?.events;
  events?.pop();
  if (events?.length === 0) state.counters.delete(name);
}

export function resetSlots(name: string) {
  state.counters.delete(name);
}

// For tests only: moves the clock of the counters forward. Only a route of the test build calls it.
export function advanceRateLimitClock(ms: number) {
  state.skewMs += ms;
}
