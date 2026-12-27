import { headerUserOf } from '@/app/header-user';
import { currentAccount } from '@/app/auth-http';
import { currentLanguage } from '@/app/language-http';
import { textsFor } from '@/domain/i18n/texts';
import { readPartyName } from '@/server/party-name';
import { canCreateAnnouncement, canEditAnnouncement } from '@/domain/announcements';
import type { FeatureKey } from '@/domain/features';
import { canCreatePage } from '@/domain/pages';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { failedLoginLimit } from '@/domain/rate-limit';
import { safeReturnPath } from '@/domain/return-path';
import { formatProgrammeDay } from '@/domain/time-format';
import { loadAdminOverview } from '@/server/admin-overview';
import { httpsEnabled } from '@/server/environment';
import { listActiveAnnouncements } from '@/server/announcements';
import { chatActor } from '@/server/chat/access';
import { readEnabledFeatures } from '@/server/features';
import { loadNavigationPages } from '@/server/pages';
import { loadHomeSchedule } from '@/server/schedule';
import { loadHomeGames } from '@/server/tournament-participation';
import { loadUnreadChatOverview } from '@/server/unread';
import { SiteShell } from '@/ui/components/site-shell';
import { HomePage } from '@/ui/home-page';
import type { Language } from '@/domain/i18n/languages';

const homeAnnouncementLimit = 5;

// A section that cannot be loaded is shown as failed; the rest of the page stays usable.
const orFailed = <Value,>(what: string, loading: Promise<Value>): Promise<Value | null> =>
  loading.catch((error: unknown) => {
    console.error(`Could not load the ${what} for the home page:`, error);
    return null;
  });

async function loadOverview(language: Language, account: NonNullable<Awaited<ReturnType<typeof currentAccount>>>) {
  const enabled = await readEnabledFeatures();
  // undefined: the area is switched off and the page has no such section.
  const section = <Value,>(feature: FeatureKey, what: string, load: () => Promise<Value>) =>
    enabled.has(feature) ? orFailed(what, load()) : undefined;
  const [admin, announcements, games, schedule, chats, pages] = await Promise.all([
    canPerformGlobalAction(account, adminDashboardAction)
      ? orFailed('figures of the administration', loadAdminOverview(account))
      : undefined,
    section('announcements', 'announcements', () => listActiveAnnouncements(language, account, homeAnnouncementLimit).then((list) => list.announcements)),
    section('tournaments', 'own games', () => loadHomeGames(language, String(account.id))),
    section('schedule', 'programme', () => loadHomeSchedule(language)),
    section('chat', 'unread chats', () => loadUnreadChatOverview(chatActor(account), language)),
    section('pages', 'pages', () => loadNavigationPages(account)),
  ]);
  return {
    today: formatProgrammeDay(language, new Date()),
    account: { id: String(account.id), nickname: account.nickname },
    admin: admin === 'forbidden' ? undefined : admin,
    enabled: [...enabled],
    announcements,
    games,
    schedule,
    chats,
    pages,
    canAnnounce: canCreateAnnouncement(account),
    canRestoreAnnouncements: canEditAnnouncement(account),
    canWritePages: canCreatePage(account),
  };
}

export default async function Page({ searchParams }: { searchParams: Promise<{ login?: string | string[]; next?: string | string[] }> }) {
  const { login, next } = await searchParams;
  const account = await currentAccount();
  const partyName = await readPartyName();
  const language = await currentLanguage();
  const overview = account ? await loadOverview(language, account) : null;

  const texts = textsFor(language).login;
  let loginMessage: string | undefined;
  let loginMessageKind: 'error' | 'info' = 'error';
  if (account === undefined || login === 'unavailable') {
    loginMessage = texts.unavailable;
  } else if (login === 'invalid-credentials') {
    loginMessage = texts.invalidCredentials;
  } else if (login === 'throttled') {
    loginMessage = texts.throttled(failedLoginLimit.windowMs / 60_000);
  } else if (login === 'required') {
    loginMessage = texts.required;
    loginMessageKind = 'info';
  }

  return (
    <SiteShell page="home" user={headerUserOf(account)} partyName={partyName} navigation={overview?.pages ?? []}>
      <HomePage language={language} overview={overview} loginMessage={loginMessage} loginMessageKind={loginMessageKind} returnPath={safeReturnPath(next)} partyName={partyName} certificateHelp={httpsEnabled()} />
    </SiteShell>
  );
}
