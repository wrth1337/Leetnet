// Presence of accounts, kept in the memory of this process only (see domain/presence.ts). Like the hub it lives in a
// global, because Next.js bundles route handlers apart from the server entry.
import 'server-only';
import { createPresence, type Presence } from '@/domain/presence';
import { isFeatureEnabled } from '../features';
import { publishToAll } from './hub';

const key = Symbol.for('leetnet.realtime.presence');
const registry = globalThis as typeof globalThis & { [key]?: Presence };

// Wait before a change shows, and the shortest time between two announcements.
const graceMs = 5_000;
const bundleMs = 2_000;

export const presenceEvents = { list: 'presence:list', changed: 'presence:changed' } as const;

export function presence(): Presence {
  return registry[key] ??= createPresence({
    graceMs,
    bundleMs,
    publish: (change) => {
      // Best effort like every delivery; a switched-off area announces nothing.
      isFeatureEnabled('presence').then(
        (enabled) => { if (enabled) publishToAll(presenceEvents.changed, change); },
        (error: unknown) => console.error('Could not announce the presence:', error),
      );
    },
  });
}
