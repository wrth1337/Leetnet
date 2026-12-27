// Test build only: renders the real sidebar with a page and its subpages made of test data.
import { SiteShell } from '@/ui/components/site-shell';

export default function Page() {
  return (
    <SiteShell user={{ id: '1', nickname: 'Testkonto', fullName: 'Test Konto', initials: 'TK', isAdmin: false, componentGallery: false, screen: false, certificateHelp: false }} partyName="Test-LAN" currentPageId="3"
      navigation={[{ id: '1', title: 'Testmenü', children: [{ id: '2', title: 'Erster Eintrag' }, { id: '3', title: 'Zweiter Eintrag' }] }]}>
      <main id="start" tabIndex={-1}><p>Freie Fläche</p></main>
    </SiteShell>
  );
}
