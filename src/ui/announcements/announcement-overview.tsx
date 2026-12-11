'use client';

import { useEffect, useRef, useState } from 'react';
import type { AnnouncementList as Loaded } from '@/server/announcements';
import { Button } from '@/ui/components/button';
import { useTexts } from '@/ui/i18n/language-provider';
import { Notice } from '@/ui/components/notice';
import { AnnouncementList } from './announcement-list';

// All published announcements; "load more" appends the older ones.
export function AnnouncementOverview({ initial }: { initial: Loaded }) {
  const texts = useTexts();
  const [{ announcements, nextCursor }, setList] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The first of the announcements added last. The focus moves there, also when the button is gone afterwards.
  const [addedId, setAddedId] = useState<string | null>(null);
  const added = useRef<HTMLAnchorElement>(null);
  const busy = useRef(false);

  useEffect(() => {
    added.current?.focus();
  }, [addedId]);

  async function loadOlder(before: string) {
    // A second click before the answer must not append the same part twice.
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/announcements/list?before=${encodeURIComponent(before)}`);
      const data = await response.json() as Loaded & { error?: string };
      if (!response.ok) {
        setError(data.error ?? texts.content.announcements.loadFailed);
        return;
      }
      setList((list) => ({ announcements: [...list.announcements, ...data.announcements], nextCursor: data.nextCursor }));
      setAddedId(data.announcements[0]?.id ?? null);
    } catch {
      setError(texts.common.unreachable);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  return (
    <div className="announcement-overview">
      <AnnouncementList announcements={announcements} headingLevel={2} focusedId={addedId} focusedRef={added} />
      {error && <Notice kind="error">{error}</Notice>}
      {nextCursor && (
        <Button type="button" className="announcement-more" aria-disabled={loading || undefined} onClick={() => void loadOlder(nextCursor)}>
          {loading ? texts.content.announcements.loadingMore : texts.content.announcements.loadMore}
        </Button>
      )}
    </div>
  );
}
