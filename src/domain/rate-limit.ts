// Abuse protection: how often something may happen within a sliding window.

export type RateLimit = { limit: number; windowMs: number };

// Per account and client address. A successful login resets the count.
export const failedLoginLimit: RateLimit = { limit: 5, windowMs: 5 * 60 * 1000 };
// Per account, over all its connections and chats.
export const chatSendLimit: RateLimit = { limit: 20, windowMs: 10 * 1000 };

// `events` are the times of the accepted events so far. Returns those still inside the window plus `now`,
// or null if the limit is reached. Rejected events do not count, so waiting always helps.
export function admitEvent(events: readonly number[], now: number, { limit, windowMs }: RateLimit): number[] | null {
  const recent = events.filter((at) => now - at < windowMs);
  return recent.length < limit ? [...recent, now] : null;
}
