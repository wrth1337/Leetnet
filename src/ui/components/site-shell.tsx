import type { ReactNode } from 'react';
import { unavailablePartyName } from '@/domain/party-name';
import { SiteNavigation, type NavigationEntry } from './site-navigation';
import { UserMenu, type HeaderUser } from './user-menu';

export function SiteBrand({ name }: { name: string }) {
  return (
    <a className="site-brand" href="/" aria-label={`${name} – zur Startseite`}>
      <span className="brand-mark" aria-hidden="true">L</span>
      <span className="brand-text">
        <span className="brand-name">{name}</span>
        <span className="brand-caption">Das LAN-Portal</span>
      </span>
    </a>
  );
}

export function SiteFooter() {
  return <footer className="site-footer">Powered by LANtern</footer>;
}

export function SiteShell({ children, page, user, partyName, navigation = [], currentPageId }: {
  children: ReactNode;
  page?: 'home' | 'chat' | 'account' | 'admin';
  user: HeaderUser | null;
  partyName: string | null;
  navigation?: NavigationEntry[];
  currentPageId?: string;
}) {
  const displayName = partyName ?? unavailablePartyName;
  return (
    <>
      <a className="skip-link" href="#start">Zum Inhalt springen</a>
      {/* The chat fills the window instead of growing with its content. */}
      <div className={page === 'chat' ? 'site-shell site-shell-fill' : 'site-shell'}>
        <header className="site-header">
          <SiteBrand name={displayName} />
          <SiteNavigation
            entries={user ? navigation : []}
            current={page === 'home' || page === 'chat' ? page : undefined}
            showChat={user !== null}
            currentPageId={currentPageId}
          />
          <div className="header-user">
            {user
              ? <UserMenu user={user} current={page === 'account' || page === 'admin' ? page : undefined} />
              : <a className="header-sign-in" href="/#login">Anmeldung</a>}
          </div>
        </header>
        {children}
        <SiteFooter />
      </div>
    </>
  );
}
