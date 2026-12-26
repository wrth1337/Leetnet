'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRealtime } from './connection';

// Data that the server only signals changes of: loaded once the connection stands, after every reconnect and
// whenever the caller calls `reload` for a signal. `failed` tells that the last attempt did; the data stays.
// `missing` tells that the server no longer has it, `forbidden` that this account may not read it. Without an address, as for a switched-off area, nothing is asked.
// With `change` a caller applies what it already knows to the data; `update` returns null where only the server does.
export function useLiveData<Data>(address: string | null) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [missing, setMissing] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  // One request at a time; a signal meanwhile asks for one more afterwards, so an older answer never wins.
  const loading = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  // The data as last set, and the changes made while a request runs: its answer may not contain them yet.
  const shown = useRef<Data | null>(null);
  const meanwhile = useRef<((data: Data) => Data | null)[]>([]);
  const broken = useRef(false);
  const show = useCallback((next: Data) => {
    shown.current = next;
    setData(next);
  }, []);

  const reload = useCallback((): Promise<void> => {
    if (address === null) return Promise.resolve();
    // The narrowing above does not reach into the function below.
    const from = address;
    if (loading.current) {
      again.current = true;
      return loading.current;
    }
    async function run() {
      do {
        again.current = false;
        meanwhile.current = [];
        try {
          const response = await fetch(from, { cache: 'no-store' });
          setMissing(response.status === 404);
          setForbidden(response.status === 403);
          if (!response.ok) {
            // Left unread, the answer keeps the request open.
            await response.arrayBuffer();
            throw new Error(`Request to ${from} failed with ${response.status}.`);
          }
          let next = await response.json() as Data;
          for (const update of meanwhile.current) {
            const changed = update(next);
            if (changed === null) again.current = true;
            else next = changed;
          }
          show(next);
          broken.current = false;
          setFailed(false);
        } catch {
          broken.current = true;
          setFailed(true);
        }
      } while (again.current);
      loading.current = null;
    }
    loading.current = run();
    return loading.current;
  }, [address, show]);

  const change = useCallback((update: (data: Data) => Data | null) => {
    const running = loading.current !== null;
    if (running) meanwhile.current.push(update);
    const next = shown.current === null ? null : update(shown.current);
    if (next !== null) show(next);
    // After a failure the next change asks again; without data and without a request there is nothing to change.
    if (broken.current || (next === null && (shown.current !== null || !running))) void reload();
  }, [reload, show]);

  // Whether an answer is still to come, which may have been computed before the latest change.
  const busy = useCallback(() => loading.current !== null, []);

  // What changed while there was no connection is not signalled. Without a connection the data is loaded as well.
  // Waiting for the first attempt avoids loading twice.
  const { status } = useRealtime();
  useEffect(() => {
    if (status === 'connected' || status === 'disconnected') void reload();
  }, [reload, status]);

  return { data, failed, missing, forbidden, reload, change, busy };
}
