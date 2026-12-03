import { Notice } from '@/ui/components/notice';

type Entry = { id: string; title: string; authorName: string; withdrawnAt: string; withdrawnTime: string };

export function WithdrawnAnnouncements({ announcements }: { announcements: Entry[] | null }) {
  if (announcements === null) {
    return <Notice kind="error">Die Ankündigungen konnten nicht geladen werden. Lade die Seite erneut.</Notice>;
  }
  if (announcements.length === 0) return <p>Keine zurückgenommenen Ankündigungen.</p>;
  return (
    <ul className="content-list">
      {announcements.map((item) => (
        <li key={item.id}>
          <a href={`/announcements/${item.id}`}>{item.title}</a>
          <p className="content-meta">
            von {item.authorName} · Zurückgenommen am <time dateTime={item.withdrawnAt}>{item.withdrawnTime}</time>
          </p>
        </li>
      ))}
    </ul>
  );
}
