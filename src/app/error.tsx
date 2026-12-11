'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { Button } from '@/ui/components/button';
import { BrandSidebar } from '@/ui/components/app-sidebar';
import { useTexts } from '@/ui/i18n/language-provider';
import { StatusPage } from '@/ui/status-page';

const noSubscription = () => () => {};

// An error boundary runs in the browser and cannot load data. The root layout leaves the
// stored LAN party name on <html> for it.
export default function ServerError() {
  const texts = useTexts();
  const { serverError } = texts.status;
  const partyName = useSyncExternalStore(noSubscription, () => document.documentElement.dataset.partyName, () => undefined);
  useEffect(() => {
    document.title = partyName ? `${serverError.title} – ${partyName}` : serverError.title;
  }, [partyName, serverError.title]);
  return (
    <div className="app-frame">
      <BrandSidebar partyName={partyName ?? texts.common.unavailablePartyName} />
      <div className="app-content">
        <StatusPage title={serverError.title} kind="error" fullLoad
          message={serverError.message}
          actions={<Button type="button" onClick={() => window.location.reload()}>{serverError.retry}</Button>} />
      </div>
    </div>
  );
}
