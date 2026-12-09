import { headerUserOf } from '@/app/header-user';
import { currentAccount } from '@/app/auth-http';
import { readPartyName } from '@/server/party-name';
import { canCreateAnnouncement, canEditAnnouncement } from '@/domain/announcements';
import { canCreatePage } from '@/domain/pages';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { failedLoginLimit } from '@/domain/rate-limit';
import { safeReturnPath } from '@/domain/return-path';
import { loadAdminOverview } from '@/server/admin-overview';
import { listActiveAnnouncements } from '@/server/announcements';
import { chatActor } from '@/server/chat/access';
import { loadNavigationPages } from '@/server/pages';
import { loadUnreadChatOverview } from '@/server/unread';
import { SiteShell } from '@/ui/components/site-shell';
import { HomePage } from '@/ui/home-page';

const homeAnnouncementLimit = 5;

// A section that cannot be loaded is shown as failed; the rest of the page stays usable.
const orFailed = <Value,>(what: string, loading: Promise<Value>): Promise<Value | null> =>
  loading.catch((error: unknown) => {
    console.error(`Could not load the ${what} for the home page:`, error);
    return null;
  });

async function loadOverview(account: NonNullable<Awaited<ReturnType<typeof currentAccount>>>) {
  const [admin, announcements, chats, pages] = await Promise.all([
    canPerformGlobalAction(account, adminDashboardAction)
      ? orFailed('figures of the administration', loadAdminOverview(account))
      : undefined,
    orFailed('announcements', listActiveAnnouncements(homeAnnouncementLimit).then((list) => list.announcements)),
    orFailed('unread chats', loadUnreadChatOverview(chatActor(account))),
    orFailed('pages', loadNavigationPages()),
  ]);
  return {
    account: { id: String(account.id), nickname: account.nickname },
    admin: admin === 'forbidden' ? undefined : admin,
    announcements,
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
  const overview = account ? { ...await loadOverview(account), partyName } : null;

  let loginMessage: string | undefined;
  let loginMessageKind: 'error' | 'info' = 'error';
  if (account === undefined || login === 'unavailable') {
    loginMessage = 'Die Anmeldung ist gerade nicht verfügbar. Versuche es erneut.';
  } else if (login === 'invalid-credentials') {
    loginMessage = 'Nickname oder Passwort ist ungültig.';
  } else if (login === 'throttled') {
    loginMessage = `Zu viele Fehlversuche. Warte bis zu ${failedLoginLimit.windowMs / 60_000} Minuten und versuche es dann erneut.`;
  } else if (login === 'required') {
    loginMessage = 'Melde dich an, um fortzufahren.';
    loginMessageKind = 'info';
  }

  return (
    <SiteShell page="home" user={headerUserOf(account)} partyName={partyName} navigation={overview?.pages ?? []}>
      <HomePage overview={overview} loginMessage={loginMessage} loginMessageKind={loginMessageKind} returnPath={safeReturnPath(next)} partyName={partyName} />
    </SiteShell>
  );
}
