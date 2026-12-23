// Who is online: counts open connections per account in memory. A change becomes visible only after it has lasted
// `graceMs` (a reload must not flicker), and the visible changes leave in one batch at most every `bundleMs`.
import { bundleSignals } from './signal-bundling';

export type PresenceChange = { online: string[]; offline: string[] };

type Options = {
  graceMs: number;
  bundleMs: number;
  // Receives one batch of visible changes; never an empty one.
  publish: (change: PresenceChange) => void;
};

export function createPresence({ graceMs, bundleMs, publish }: Options) {
  const connections = new Map<string, number>();
  // Accounts that switched "show online status" off; absent means shown.
  const hidden = new Set<string>();
  // What the clients have been told.
  const shown = new Set<string>();
  const waiting = new Map<string, ReturnType<typeof setTimeout>>();
  // Changes not yet announced; the last state of an account wins.
  const pending = new Map<string, boolean>();

  const flush = bundleSignals(() => {
    if (pending.size === 0) return;
    const change: PresenceChange = { online: [], offline: [] };
    for (const [id, online] of pending) (online ? change.online : change.offline).push(id);
    pending.clear();
    publish(change);
  }, bundleMs);

  const isOnline = (id: string) => (connections.get(id) ?? 0) > 0 && !hidden.has(id);

  // Starts the wait when the account's state differs from what the clients know; a state that returns to it before
  // the wait ends changes nothing.
  function settle(id: string) {
    const timer = waiting.get(id);
    if (isOnline(id) === shown.has(id)) {
      if (timer) clearTimeout(timer);
      waiting.delete(id);
      return;
    }
    if (timer) return;
    waiting.set(id, setTimeout(() => {
      waiting.delete(id);
      const online = isOnline(id);
      if (online === shown.has(id)) return;
      if (online) shown.add(id);
      else shown.delete(id);
      pending.set(id, online);
      flush();
    }, graceMs));
  }

  return {
    connect(id: string, visible: boolean) {
      connections.set(id, (connections.get(id) ?? 0) + 1);
      if (!visible) hidden.add(id);
      else hidden.delete(id);
      settle(id);
    },
    disconnect(id: string) {
      const left = (connections.get(id) ?? 0) - 1;
      if (left > 0) connections.set(id, left);
      else {
        connections.delete(id);
        // Nothing more to hide, and the entry must not outlive the account's connections.
        hidden.delete(id);
      }
      settle(id);
    },
    setVisible(id: string, visible: boolean) {
      if (visible) hidden.delete(id);
      else if (connections.has(id)) hidden.add(id);
      settle(id);
    },
    // The accounts the clients have been told are online.
    online: () => [...shown],
  };
}

export type Presence = ReturnType<typeof createPresence>;
