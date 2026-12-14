import type { ChatListEntry } from '@/domain/chat-list';
import type { FeatureKey } from '@/domain/features';
import type { Language } from '@/domain/i18n/languages';
import { textsFor } from '@/domain/i18n/texts';
import type { AdminOverview } from '@/server/admin-overview';
import type { AnnouncementEntry } from '@/server/announcements';
import type { HomeSchedule } from '@/server/schedule';
import type { HomeGame } from '@/server/tournament-participation';
import { ViewHeader } from '@/ui/components/view-header';
import { AdminSection } from './admin-overview';
import { AnnouncementSection } from './announcement-list';
import { ChatSection } from './chat-section';
import { GameSection } from './game-section';
import { NowNext } from './now-next';
import { PageSection } from './page-section';
import { ScheduleSection } from './schedule-section';

// null in a section's data: it could not be loaded. undefined: its area is switched off, or, for `admin`,
// the account gets no figures.
export type HomeOverviewProps = {
  // The date of the event's day, spelled out.
  today: string;
  account: { id: string; nickname: string };
  admin?: AdminOverview | null;
  enabled: FeatureKey[];
  announcements?: AnnouncementEntry[] | null;
  games?: HomeGame[] | null;
  schedule?: HomeSchedule | null;
  chats?: { entry: ChatListEntry; count: number }[] | null;
  pages?: { id: string; title: string }[] | null;
  canAnnounce: boolean;
  canRestoreAnnouncements: boolean;
  canWritePages: boolean;
};

export function HomeOverview({ language, today, account, admin, enabled, announcements, games, schedule, chats, pages, canAnnounce, canRestoreAnnouncements, canWritePages }: HomeOverviewProps & { language: Language }) {
  const texts = textsFor(language).home;
  return (
    <main className="view home-view" id="start" tabIndex={-1}>
      <ViewHeader eyebrow={today} title={texts.greeting(account.nickname)} />
      {schedule && <NowNext now={schedule.now} next={schedule.next} />}
      {admin !== undefined && <AdminSection language={language} overview={admin} enabled={enabled} />}
      {/* Without announcements the other sections take the whole width. The own games come first: in a narrow
          window they stand above the announcements, in a wide one at the top of the right column. */}
      <div className={announcements === undefined ? 'home-columns home-columns-single' : 'home-columns'}>
        <div className="home-own">{games !== undefined && <GameSection games={games} />}</div>
        {announcements !== undefined && (
          <div className="home-main">
            <AnnouncementSection announcements={announcements} canCreate={canAnnounce} canEdit={canRestoreAnnouncements} />
          </div>
        )}
        <div className="home-side">
          {schedule !== undefined && <ScheduleSection schedule={schedule} />}
          {chats !== undefined && <ChatSection chats={chats} ownId={account.id} />}
          {pages !== undefined && <PageSection pages={pages} canCreate={canWritePages} />}
        </div>
      </div>
    </main>
  );
}
