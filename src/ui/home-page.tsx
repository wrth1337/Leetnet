import { LoginForm } from '@/ui/login-form';

export function HomePage({ signedIn, loginMessage, partyName }: { signedIn: boolean; loginMessage?: string; partyName: string | null }) {
  return (
    <main className="page-content" id="start" tabIndex={-1}>
      <section className="welcome" aria-labelledby="welcome-title">
        <p className="eyebrow">Willkommen im LAN</p>
        <h1 id="welcome-title">Dein Portal für die LAN-Party.</h1>
        <p className="welcome-copy">
          {partyName === null
            ? 'Der LAN-Name ist gerade nicht verfügbar.'
            : `${partyName} bringt alles zusammen, was du für deine LAN-Party brauchst.`}
        </p>
        <div className="welcome-note">
          <span className="note-marker" aria-hidden="true" />
          <p>Hinweise und Neuigkeiten findest du künftig hier auf der Startseite.</p>
        </div>
      </section>

      {!signedIn && <LoginForm message={loginMessage} />}
    </main>
  );
}
