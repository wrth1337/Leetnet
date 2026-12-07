'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { adoptOpenUploads, recheckPausedUploads, useUploads, type OpenUpload } from './uploads';
import { useRealtime, useRealtimeEvent } from '@/ui/realtime/connection';

// The event carries no content: the server renders again what this account may see. The same whenever the
// connection is established, because events sent before are lost. Paused uploads check whether they may still
// continue. `openUploads`: the account's unfinished uploads when the page was loaded.
export function FilesLiveUpdates({ openUploads }: { openUploads: readonly OpenUpload[] }) {
  const router = useRouter();
  const { status } = useRealtime();
  useEffect(() => adoptOpenUploads(openUploads), [openUploads]);
  useRealtimeEvent(['files:changed'], () => {
    router.refresh();
    void recheckPausedUploads();
  });
  useEffect(() => {
    if (status === 'connected') router.refresh();
  }, [status, router]);
  // The own upload shows up even without the live connection.
  const done = useUploads().uploads.filter((upload) => upload.status === 'done').length;
  useEffect(() => {
    if (done > 0) router.refresh();
  }, [done, router]);
  return null;
}
