import { currentAccount } from '@/app/auth-http';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { readPartyName } from '@/server/party-name';
import { SiteShell } from '@/ui/components/site-shell';
import { HomePage } from '@/ui/home-page';

export default async function Page({ searchParams }: { searchParams: Promise<{ login?: string | string[] }> }) {
  const { login } = await searchParams;
  const account = await currentAccount();
  const partyName = await readPartyName();
  const signedIn = Boolean(account);

  let loginMessage: string | undefined;
  if (account === undefined || login === 'unavailable') {
    loginMessage = 'Die Anmeldung ist gerade nicht verfügbar. Versuche es erneut.';
  } else if (login === 'invalid-credentials') {
    loginMessage = 'Nickname oder Passwort ist ungültig.';
  } else if (login === 'required') {
    loginMessage = 'Melde dich an, um dein Konto zu öffnen.';
  }

  return (
    <SiteShell page="home" signedIn={signedIn} showAdmin={canPerformGlobalAction(account, adminDashboardAction)} partyName={partyName}>
      <HomePage signedIn={signedIn} loginMessage={loginMessage} partyName={partyName} />
    </SiteShell>
  );
}
