// Test build only: renders the real header with a drop-down entry made of test data.
import { SiteShell } from '@/ui/components/site-shell';

export default function Page() {
  return (
    <SiteShell user={{ nickname: 'Testkonto', initials: 'TK', isAdmin: false }} partyName="Test-LAN"
      navigation={[{ id: '1', title: 'Testmenü', children: [{ id: '2', title: 'Erster Eintrag' }, { id: '3', title: 'Zweiter Eintrag' }] }]}>
      <main id="start" tabIndex={-1}><p>Freie Fläche</p></main>
    </SiteShell>
  );
}
