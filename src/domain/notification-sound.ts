// How often a browser makes a sound. Which tab makes it is decided in domain/notifications.
export const soundPause = 3_000;

// Whether a sound may follow one played at `lastAt`. A time in the future means the clock was turned back.
export const mayPlaySound = (lastAt: number | null, now: number) =>
  lastAt === null || now - lastAt >= soundPause || lastAt > now;
