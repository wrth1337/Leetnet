import type { ReactNode } from 'react';

export function SiteShell({ children, page, signedIn, showAdmin, partyName }: {
  children: ReactNode;
  page: 'home' | 'account' | 'admin';
  signedIn: boolean;
  showAdmin: boolean;
  partyName: string | null;
}) {
  const displayName = partyName ?? 'LAN-Name nicht verfügbar';
  return (
    <>
      <a className="skip-link" href="#start">Zum Inhalt springen</a>
      <div className="site-shell">
        <header className="site-header">
          <a className="site-brand" href="/" aria-label={`${displayName} – zur Startseite`}>
            <span className="brand-mark" aria-hidden="true">L</span>
            <span>
              <span className="brand-name">{displayName}</span>
              <span className="brand-caption">Das LAN-Portal</span>
            </span>
          </a>
          <nav className="site-navigation" aria-label="Hauptnavigation">
            <a href="/" aria-current={page === 'home' ? 'page' : undefined}>Startseite</a>
            {signedIn ? (
              <a href="/account" aria-current={page === 'account' ? 'page' : undefined}>Mein Konto</a>
            ) : (
              <a href="/#login">Anmeldung</a>
            )}
            {showAdmin && <a href="/admin" aria-current={page === 'admin' ? 'page' : undefined}>Verwaltung</a>}
          </nav>
        </header>
        {children}
        <footer className="site-footer">Powered bei LANtern</footer>
      </div>
    </>
  );
}
