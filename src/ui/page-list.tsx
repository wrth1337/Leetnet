import { Notice } from '@/ui/components/notice';
import { Badge } from '@/ui/components/badge';
import { EmptyState } from '@/ui/components/empty-state';
import { AppLink } from '@/ui/components/app-link';

type Entry = { id: string; title: string; authorName: string; own: boolean; updatedAt: string; updatedDay: string };

export function PageList({ pages }: { pages: Entry[] | null }) {
  if (pages === null) return <Notice kind="error">Die Seiten konnten nicht geladen werden. Lade die Seite erneut.</Notice>;
  if (pages.length === 0) return <EmptyState>Noch keine Seiten.</EmptyState>;
  return (
    <ul className="content-list">
      {pages.map((page) => (
        <li key={page.id}>
          <AppLink href={`/pages/${page.id}`}>{page.title}</AppLink>
          {page.own && <Badge tone="accent">Eigene Seite</Badge>}
          <p className="content-meta">
            von {page.authorName} · Zuletzt geändert am <time dateTime={page.updatedAt}>{page.updatedDay}</time>
          </p>
        </li>
      ))}
    </ul>
  );
}
