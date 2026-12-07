import type { ReactNode } from 'react';
import { unavailablePartyName } from '@/domain/party-name';
import type { AdminViewKey } from '@/ui/admin/admin-views';
import { AppSidebar, type NavigationEntry } from './app-sidebar';
import type { HeaderUser } from './user-menu';

// The frame of every page: the sidebar and next to it the content surface (docs/design-system.md).
export function SiteShell({ children, page, user, partyName, navigation = [], currentPageId, adminView, fill }: {
  children: ReactNode;
  page?: 'home' | 'chat' | 'files' | 'announcements' | 'account' | 'admin';
  user: HeaderUser | null;
  partyName: string | null;
  navigation?: NavigationEntry[];
  currentPageId?: string;
  adminView?: AdminViewKey;
  // The content fills the window and scrolls inside; chat and files always do.
  fill?: boolean;
}) {
  return (
    <>
      <a className="skip-link" href="#start">Zum Inhalt springen</a>
      {/* Chat, files and lists with detail fill the window instead of growing with their content. */}
      <div className={page === 'chat' || page === 'files' || fill ? 'app-frame app-frame-fill' : 'app-frame'}>
        <AppSidebar
          partyName={partyName ?? unavailablePartyName}
          user={user}
          entries={user ? navigation : []}
          current={page === 'admin' ? undefined : page}
          currentPageId={currentPageId}
          adminView={adminView}
        />
        <div className="app-content">{children}</div>
      </div>
    </>
  );
}
