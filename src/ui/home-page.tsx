import { LoginForm } from '@/ui/login-form';
import { HomeOverview, type HomeOverviewProps } from '@/ui/home/home-overview';

type SignedOut = { loginMessage?: string; loginMessageKind?: 'error' | 'info'; returnPath?: string | null; partyName: string | null };

// Signed in: the overview. Signed out: the greeting and the sign-in.
export function HomePage({ overview, loginMessage, loginMessageKind, returnPath, partyName }: SignedOut & { overview: HomeOverviewProps | null }) {
  if (overview) return <HomeOverview {...overview} />;
  return (
    <main className="page-content sign-in" id="start" tabIndex={-1}>
      <section className="welcome" aria-labelledby="welcome-title">
        <p className="eyebrow">Willkommen im LAN</p>
        <h1 id="welcome-title">Dein Portal für die LAN-Party.</h1>
        <p className="welcome-copy">
          {partyName === null
            ? 'Der LAN-Name ist gerade nicht verfügbar.'
            : `${partyName} bringt alles zusammen, was du für deine LAN-Party brauchst.`}
        </p>
      </section>
      <LoginForm message={loginMessage} messageKind={loginMessageKind} returnPath={returnPath} />
    </main>
  );
}
