import { LoginForm } from '@/ui/login-form';
import { Notice } from '@/ui/components/notice';

type Preview = { id: string; title: string; excerpt: string; authorName: string };

export function HomePage({ signedIn, loginMessage, loginMessageKind, returnPath, partyName, pages, announcements, canAnnounce = false, canRestoreAnnouncements = false, canWritePages = false }: {
  signedIn: boolean;
  loginMessage?: string;
  loginMessageKind?: 'error' | 'info';
  returnPath?: string | null;
  partyName: string | null;
  pages: Preview[] | null;
  announcements?: (Preview & { commentCount: number })[] | null;
  canAnnounce?: boolean;
  canRestoreAnnouncements?: boolean;
  canWritePages?: boolean;
}) {
  return (
    <main className={signedIn ? 'page-content home-overview' : 'page-content'} id="start" tabIndex={-1}>
      <section className="welcome" aria-labelledby="welcome-title">
        <p className="eyebrow">Willkommen im LAN</p>
        <h1 id="welcome-title">Dein Portal für die LAN-Party.</h1>
        <p className="welcome-copy">
          {partyName === null
            ? 'Der LAN-Name ist gerade nicht verfügbar.'
            : `${partyName} bringt alles zusammen, was du für deine LAN-Party brauchst.`}
        </p>
      </section>

      {signedIn && (
        <section className="announcements" aria-labelledby="announcements-title">
          <div className="section-heading">
            <h2 id="announcements-title">Ankündigungen</h2>
            <div className="section-actions">
              {canRestoreAnnouncements && <a href="/announcements/withdrawn">Zurückgenommene Ankündigungen</a>}
              {canAnnounce && <a className="button button-small" href="/announcements/new">Ankündigung verfassen</a>}
            </div>
          </div>
          {announcements == null ? (
            <Notice kind="error">Die Ankündigungen konnten nicht geladen werden. Lade die Seite erneut.</Notice>
          ) : announcements.length === 0 ? (
            <p>Keine aktuellen Ankündigungen.</p>
          ) : (
            announcements.map((item) => (
              <article key={item.id} className="announcement">
                <h3><a href={`/announcements/${item.id}`}>{item.title}</a></h3>
                <p className="excerpt">{item.excerpt}</p>
                <p className="content-meta">
                  von {item.authorName} · {item.commentCount === 1 ? '1 Kommentar' : `${item.commentCount} Kommentare`}
                </p>
              </article>
            ))
          )}
        </section>
      )}

      {signedIn && (
        <section className="recent-pages" aria-labelledby="pages-title">
          <div className="section-heading">
            <h2 id="pages-title">Seiten</h2>
            <div className="section-actions">
              <a href="/pages/all">Alle Seiten</a>
              {canWritePages && <a className="button button-small" href="/pages/new">Seite verfassen</a>}
            </div>
          </div>
          {pages === null ? (
            <Notice kind="error">Die Seiten konnten nicht geladen werden. Lade die Startseite erneut.</Notice>
          ) : pages.length === 0 ? (
            <p>Noch keine Seiten.</p>
          ) : (
            pages.map((page) => (
              <article key={page.id} className="page-preview">
                <h3><a href={`/pages/${page.id}`}>{page.title}</a></h3>
                <p className="excerpt">{page.excerpt}</p>
                <p className="content-meta">von {page.authorName}</p>
              </article>
            ))
          )}
        </section>
      )}

      {!signedIn && <LoginForm message={loginMessage} messageKind={loginMessageKind} returnPath={returnPath} />}
    </main>
  );
}
