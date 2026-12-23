// Abuse protection: how often something may happen within a sliding window.

export type RateLimit = { limit: number; windowMs: number };

// Failed password checks per account and client address. A successful one resets the count.
export const failedLoginLimit: RateLimit = { limit: 5, windowMs: 5 * 60 * 1000 };
// Failed password checks per client address, over all nicknames. Successful ones do not count.
export const failedAddressLimit: RateLimit = { limit: 20, windowMs: 60 * 1000 };
// Per account, over all announcements.
export const commentLimit: RateLimit = { limit: 30, windowMs: 60 * 1000 };
// Per account, over all its connections and chats.
export const chatSendLimit: RateLimit = { limit: 20, windowMs: 10 * 1000 };
// Per account, over all its connections and chats. Toggling a reaction is as cheap as a click, so a little more than sending.
export const chatReactionLimit: RateLimit = { limit: 30, windowMs: 10 * 1000 };

// `events` are the times of the accepted events so far. Returns those still inside the window plus `now`,
// or null if the limit is reached. Rejected events do not count, so waiting always helps.
export function admitEvent(events: readonly number[], now: number, { limit, windowMs }: RateLimit): number[] | null {
  const recent = events.filter((at) => now - at < windowMs);
  return recent.length < limit ? [...recent, now] : null;
}
