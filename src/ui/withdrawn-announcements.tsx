import { Notice } from '@/ui/components/notice';
import { EmptyState } from '@/ui/components/empty-state';
import { AppLink } from '@/ui/components/app-link';
import { PersonLink } from '@/ui/components/person-link';

type Entry = { id: string; title: string; authorId: string; authorName: string; withdrawnAt: string; withdrawnTime: string };

export function WithdrawnAnnouncements({ announcements }: { announcements: Entry[] | null }) {
  if (announcements === null) {
    return <Notice kind="error">Die Ankündigungen konnten nicht geladen werden. Lade die Seite erneut.</Notice>;
  }
  if (announcements.length === 0) return <EmptyState>Keine zurückgenommenen Ankündigungen.</EmptyState>;
  return (
    <ul className="content-list">
      {announcements.map((item) => (
        <li key={item.id}>
          <AppLink href={`/announcements/${item.id}`}>{item.title}</AppLink>
          <p className="content-meta">
            von <PersonLink id={item.authorId}>{item.authorName}</PersonLink> · Zurückgenommen am <time dateTime={item.withdrawnAt}>{item.withdrawnTime}</time>
          </p>
        </li>
      ))}
    </ul>
  );
}
