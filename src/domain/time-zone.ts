// The time zone of the event: one per installation, whatever the device of the reader says. The server holds it
// per process (server/time-zone.ts keeps it current), the browser reads it from <html data-time-zone>.
export const defaultTimeZone = 'Europe/Berlin';

// On globalThis, so that the server entry and the bundles of Next.js see the same value.
const serverState = globalThis as { leetnetTimeZone?: string };

export function eventTimeZone(): string {
  if (typeof document !== 'undefined') return document.documentElement.dataset.timeZone ?? defaultTimeZone;
  return serverState.leetnetTimeZone ?? defaultTimeZone;
}

export function applyTimeZone(timeZone: string): void {
  serverState.leetnetTimeZone = timeZone;
}

// The IANA name as this platform spells it, or null. Offsets such as "+01:00" know no summer time and do not count.
export function normalizeTimeZone(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 64 || !/^[A-Za-z]+(\/[A-Za-z0-9_+-]+)*$/.test(value.trim())) return null;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: value.trim() }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

// What the settings offer. The stored zone is listed even where the platform spells it differently.
export function timeZoneChoices(current: string): string[] {
  return [...new Set([...Intl.supportedValuesOf('timeZone'), 'UTC', current])].sort();
}
