import { headerUserOf } from '@/app/header-user';
import { currentAccount } from '@/app/auth-http';
import { readPartyName } from '@/server/party-name';
import { canCreateAnnouncement, canEditAnnouncement } from '@/domain/announcements';
import { canCreatePage } from '@/domain/pages';
import { failedLoginLimit } from '@/domain/rate-limit';
import { safeReturnPath } from '@/domain/return-path';
import { listActiveAnnouncements } from '@/server/announcements';
import { listNavigationPages, listRecentPages } from '@/server/pages';
import { SiteShell } from '@/ui/components/site-shell';
import { HomePage } from '@/ui/home-page';

export default async function Page({ searchParams }: { searchParams: Promise<{ login?: string | string[]; next?: string | string[] }> }) {
  const { login, next } = await searchParams;
  const account = await currentAccount();
  const partyName = await readPartyName();
  const signedIn = Boolean(account);
  const [navigation, pages, announcements] = signedIn
    ? await Promise.all([listNavigationPages(), listRecentPages().catch((error: unknown) => {
      console.error('Could not load the pages for the home page:', error);
      return null;
    }), listActiveAnnouncements().catch((error: unknown) => {
      console.error('Could not load the announcements for the home page:', error);
      return null;
    })])
    : [[], [], []];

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
    <SiteShell page="home" user={headerUserOf(account)} partyName={partyName} navigation={navigation}>
      <HomePage signedIn={signedIn} loginMessage={loginMessage} loginMessageKind={loginMessageKind} returnPath={safeReturnPath(next)} partyName={partyName} pages={pages} announcements={announcements} canAnnounce={canCreateAnnouncement(account)}
        canRestoreAnnouncements={canEditAnnouncement(account)} canWritePages={canCreatePage(account)} />
    </SiteShell>
  );
}
