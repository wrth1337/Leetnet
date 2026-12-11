'use client';

import { useRouter } from 'next/navigation';
import { useRealtimeEvent } from './connection';

// An admin switched an area on or off: load what is open again, so it appears or disappears for everyone.
// After a lost connection the event may have been missed.
export function FeatureRefresh() {
  const router = useRouter();
  useRealtimeEvent(['features:changed', 'connect'], () => router.refresh());
  return null;
}
