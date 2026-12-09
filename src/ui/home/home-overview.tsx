import type { ChatListEntry } from '@/domain/chat-list';
import type { AdminOverview } from '@/server/admin-overview';
import type { AnnouncementEntry } from '@/server/announcements';
import { ViewHeader } from '@/ui/components/view-header';
import { AdminSection } from './admin-overview';
import { AnnouncementSection } from './announcement-list';
import { ChatSection } from './chat-section';
import { PageSection } from './page-section';

// null in a section's data: it could not be loaded. `admin` undefined: the account gets no figures.
export type HomeOverviewProps = {
  partyName: string | null;
  account: { id: string; nickname: string };
  admin?: AdminOverview | null;
  announcements: AnnouncementEntry[] | null;
  chats: { entry: ChatListEntry; count: number }[] | null;
  pages: { id: string; title: string }[] | null;
  canAnnounce: boolean;
  canRestoreAnnouncements: boolean;
  canWritePages: boolean;
};

export function HomeOverview({ partyName, account, admin, announcements, chats, pages, canAnnounce, canRestoreAnnouncements, canWritePages }: HomeOverviewProps) {
  return (
    <main className="view home-view" id="start" tabIndex={-1}>
      <ViewHeader title={partyName ?? 'Startseite'}>
        <p className="home-greeting">Willkommen zurück, {account.nickname}.</p>
      </ViewHeader>
      {admin !== undefined && <AdminSection overview={admin} />}
      <div className="home-columns">
        <AnnouncementSection announcements={announcements} canCreate={canAnnounce} canEdit={canRestoreAnnouncements} />
        <div className="home-side">
          <ChatSection chats={chats} ownId={account.id} />
          <PageSection pages={pages} canCreate={canWritePages} />
        </div>
      </div>
    </main>
  );
}
