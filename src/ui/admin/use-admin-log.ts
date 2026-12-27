'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { LogEntry } from '@/domain/admin-log';
import type { AdminLog } from '@/server/admin-log';

const refreshMilliseconds = 2000;

async function fetchLog(query: string, signal: AbortSignal): Promise<AdminLog> {
  const response = await fetch(`/admin/log/entries?${query}`, { cache: 'no-store', signal });
  // Signed out or no longer an admin: the page itself says what to do.
  if (response.status === 401 || response.status === 404) window.location.reload();
  if (!response.ok) throw new Error(`Status ${response.status}`);
  return await response.json() as AdminLog;
}

type State = { query: string; entries: LogEntry[]; next: string | null; persons: AdminLog['persons'] };

// The newest part is asked again every two seconds, which also finds the backups that scripts write. Older parts are
// appended on demand. After a change of the filters the former entries stay until the answer is there; `log` is null
// only before the first one.
export function useAdminLog(query: string) {
  const [state, setState] = useState<State | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    const abort = controller.current = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      if (document.visibilityState === 'visible') {
        try {
          const log = await fetchLog(query, abort.signal);
          if (abort.signal.aborted) return;
          setState((current) => merge(current, query, log));
          setFailed(false);
        } catch {
          if (abort.signal.aborted) return;
          setFailed(true);
        }
      }
      // The next request starts only after the answer to the last one.
      timer = setTimeout(poll, refreshMilliseconds);
    };
    void poll();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [query]);

  const before = state?.query === query ? state.next : null;
  const loadOlder = useCallback(async () => {
    const signal = controller.current?.signal;
    if (before === null || busy.current || !signal) return;
    busy.current = true;
    setLoadingOlder(true);
    try {
      const log = await fetchLog(`${query}&before=${before}`, signal);
      setState((current) => current?.query !== query || current.next !== before ? current
        : { ...current, entries: [...current.entries, ...log.entries], next: log.next });
      setFailed(false);
    } catch {
      if (!signal.aborted) setFailed(true);
    } finally {
      busy.current = false;
      setLoadingOlder(false);
    }
  }, [query, before]);

  return { log: state, failed, loadingOlder, loadOlder };
}

// New entries go on top of those already loaded. More new ones than one part holds would leave a gap, so then the
// list starts over.
function merge(current: State | null, query: string, log: AdminLog): State {
  if (current?.query !== query) return { query, ...log };
  const newest = new Set(log.entries.map(({ id }) => id));
  const older = current.entries.filter(({ id }) => !newest.has(id));
  if (older.length === current.entries.length && log.next !== null) return { query, ...log };
  return {
    query, persons: log.persons, entries: [...log.entries, ...older],
    next: older.length > 0 ? current.next : log.next,
  };
}
