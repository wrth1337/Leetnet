import type { Language } from '@/domain/i18n/languages';
import { textsFor } from '@/domain/i18n/texts';
import { LoginForm } from '@/ui/login-form';
import { HomeOverview, type HomeOverviewProps } from '@/ui/home/home-overview';

type SignedOut = { loginMessage?: string; loginMessageKind?: 'error' | 'info'; returnPath?: string | null; partyName: string | null; certificateHelp: boolean };

// Signed in: the overview. Signed out: the greeting and the sign-in.
export function HomePage({ language, overview, loginMessage, loginMessageKind, returnPath, partyName, certificateHelp }: SignedOut & { language: Language; overview: HomeOverviewProps | null }) {
  if (overview) return <HomeOverview language={language} {...overview} />;
  const texts = textsFor(language).login;
  return (
    <main className="page-content sign-in" id="start" tabIndex={-1}>
      <section className="welcome" aria-labelledby="welcome-title">
        <p className="eyebrow">{texts.welcomeEyebrow}</p>
        <h1 id="welcome-title">{texts.welcomeHeading}</h1>
        <p className="welcome-copy">
          {partyName === null ? texts.welcomeWithoutName : texts.welcomeCopy(partyName)}
        </p>
      </section>
      <LoginForm message={loginMessage} messageKind={loginMessageKind} returnPath={returnPath} certificateHelp={certificateHelp} />
    </main>
  );
}
