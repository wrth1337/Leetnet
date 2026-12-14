'use client';

import { useEffect, useState } from 'react';

// The current time, renewed every minute, so "today" and "Yesterday" stay right in an open view.
export function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
