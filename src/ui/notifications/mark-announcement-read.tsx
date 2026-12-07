'use client';

import { useEffect } from 'react';
import { postRead } from './use-notifications';

// Opening an announcement reads it, however one got there. If that fails it just stays new in the bell.
export function MarkAnnouncementRead({ id }: { id: string }) {
  useEffect(() => {
    void postRead([{ kind: 'announcement', id }]);
  }, [id]);
  return null;
}
