'use client';

import { useTexts } from '@/ui/i18n/language-provider';
import { Notice } from '@/ui/components/notice';
import { Badge } from '@/ui/components/badge';
import { EmptyState } from '@/ui/components/empty-state';
import { AppLink } from '@/ui/components/app-link';

type Entry = { id: string; title: string; authorName: string; own: boolean; updatedAt: string; updatedDay: string };

export function PageList({ pages }: { pages: Entry[] | null }) {
  const texts = useTexts().content.pages;
  if (pages === null) return <Notice kind="error">{texts.loadFailedReload}</Notice>;
  if (pages.length === 0) return <EmptyState>{texts.empty}</EmptyState>;
  return (
    <ul className="content-list">
      {pages.map((page) => (
        <li key={page.id}>
          <AppLink href={`/pages/${page.id}`}>{page.title}</AppLink>
          {page.own && <Badge tone="accent">{texts.own}</Badge>}
          <p className="content-meta">
            {texts.by} {page.authorName} · {texts.lastChanged} <time dateTime={page.updatedAt}>{page.updatedDay}</time>
          </p>
        </li>
      ))}
    </ul>
  );
}
