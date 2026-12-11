import { FeatureOffPage } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
import type { ReactNode } from 'react';
import { requireAccount } from '@/app/auth-http';
import { headerUserOf } from '@/app/header-user';
import { isAdmin } from '@/domain/permissions';
import { loadCatalog } from '@/server/files/catalog';
import { listOpenUploads } from '@/server/files/uploads';
import { listNavigationPages } from '@/server/pages';
import { readPartyName } from '@/server/party-name';
import { SiteShell } from '@/ui/components/site-shell';
import { FilesView } from '@/ui/files/files-view';
import { currentLanguage } from '@/app/language-http';

// The category list stays in place while the open category below /files changes.
export default async function Layout({ children }: { children: ReactNode }) {
  if (!await isFeatureEnabled('files')) return <FeatureOffPage />;
  const account = await requireAccount();
  const [partyName, navigation, catalog, openUploads] = await Promise.all([
    readPartyName(),
    listNavigationPages(account),
    currentLanguage().then((language) => loadCatalog(language, account)).catch((error: unknown) => {
      console.error('Could not load the file catalog:', error);
      return null;
    }),
    // Without them the page still works; only continuing after the reload is not offered.
    listOpenUploads(account).catch((error: unknown) => {
      console.error('Could not list open uploads:', error);
      return [];
    }),
  ]);
  return (
    <SiteShell page="files" user={headerUserOf(account)} partyName={partyName} navigation={navigation}>
      <FilesView catalog={catalog} openUploads={openUploads} isAdmin={isAdmin(account)}>{children}</FilesView>
    </SiteShell>
  );
}
