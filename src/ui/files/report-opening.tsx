'use client';

import { useLinkStatus } from 'next/link';
import { useEffect } from 'react';
import { useFiles } from './files-context';

// Goes inside a link to a category and tells the file area when opening it takes noticeably long. A loading.tsx
// would do the same, but then an unknown category could no longer answer with 404.
export function ReportOpening({ id }: { id: string }) {
  const { pending } = useLinkStatus();
  const { setOpening } = useFiles();
  useEffect(() => {
    if (!pending) return;
    // Fast answers do not flicker.
    const timer = setTimeout(() => setOpening(id), 300);
    return () => {
      clearTimeout(timer);
      setOpening(null);
    };
  }, [pending, id, setOpening]);
  return null;
}
