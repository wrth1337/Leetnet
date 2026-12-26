'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { adoptOpenUploads, recheckPausedUploads, useUploads, type OpenUpload } from './uploads';
import { useRealtime, useSpreadRealtimeEvent } from '@/ui/realtime/connection';
import { useFiles } from './files-context';

// The event carries no content: the server renders again what this account may see. The same whenever the
// connection is established, because events sent before are lost. Paused uploads check whether they may still
// continue. `openUploads`: the account's unfinished uploads when the page was loaded.
export function FilesLiveUpdates({ openUploads }: { openUploads: readonly OpenUpload[] }) {
  const router = useRouter();
  const { reload } = useFiles();
  const { status } = useRealtime();
  useEffect(() => adoptOpenUploads(openUploads), [openUploads]);
  // The categories (with their counts) come with the page, the lists are loaded by the tables themselves.
  useSpreadRealtimeEvent(['files:changed'], () => {
    router.refresh();
    reload();
    void recheckPausedUploads();
  });
  useEffect(() => {
    if (status === 'connected') {
      router.refresh();
      reload();
    }
  }, [status, router, reload]);
  // The own upload shows up even without the live connection.
  const done = useUploads().uploads.filter((upload) => upload.status === 'done').length;
  useEffect(() => {
    if (done > 0) {
      router.refresh();
      reload();
    }
  }, [done, router, reload]);
  return null;
}
