'use client';

import { useEffect, useState } from 'react';

// The time according to the server, renewed every 30 seconds, so a wrong clock on the device does not matter.
// `now` is the server's time when the data was loaded.
export function useServerClock(now: string) {
  const [ticked, setTicked] = useState(() => Date.parse(now));
  useEffect(() => {
    const offset = Date.parse(now) - Date.now();
    const timer = window.setInterval(() => setTicked(Date.now() + offset), 30_000);
    return () => window.clearInterval(timer);
  }, [now]);
  return Math.max(ticked, Date.parse(now));
}
