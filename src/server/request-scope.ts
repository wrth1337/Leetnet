import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';

// What one route handler request has already read, so that the same setting is not read twice. Server components
// share a read through React's `cache()`; a route handler has no such scope, and neither do Socket.IO events and
// background work, where `scoped` returns a fresh value on every call.
const requestScope = new AsyncLocalStorage<Map<symbol, unknown>>();

export const runInRequestScope = <T>(work: () => Promise<T>): Promise<T> => requestScope.run(new Map(), work);

// The value of `load` for the current request scope, read once; outside a scope, read on every call.
export function scoped<T>(key: symbol, load: () => Promise<T>): Promise<T> {
  const values = requestScope.getStore();
  if (!values) return load();
  if (!values.has(key)) values.set(key, load());
  return values.get(key) as Promise<T>;
}
