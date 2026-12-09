'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { unavailablePartyName } from '@/domain/party-name';
import { Button } from '@/ui/components/button';
import { BrandSidebar } from '@/ui/components/app-sidebar';
import { StatusPage } from '@/ui/status-page';

const noSubscription = () => () => {};

// An error boundary runs in the browser and cannot load data. The root layout leaves the
// stored LAN party name on <html> for it.
export default function ServerError() {
  const partyName = useSyncExternalStore(noSubscription, () => document.documentElement.dataset.partyName, () => undefined);
  useEffect(() => {
    document.title = partyName ? `Serverfehler – ${partyName}` : 'Serverfehler';
  }, [partyName]);
  return (
    <div className="app-frame">
      <BrandSidebar partyName={partyName ?? unavailablePartyName} />
      <div className="app-content">
        <StatusPage title="Serverfehler" kind="error" fullLoad
          message="Beim Laden dieser Seite ist etwas schiefgegangen. Versuche es erneut."
          actions={<Button type="button" onClick={() => window.location.reload()}>Erneut versuchen</Button>} />
      </div>
    </div>
  );
}
