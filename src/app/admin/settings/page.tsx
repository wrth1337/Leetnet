import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { parseFormFailure } from '@/domain/form-failure';
import { currentTexts } from '@/app/language-http';
import { readEnabledFeatures } from '@/server/features';
import { readPartyName } from '@/server/party-name';
import { SettingsView } from '@/ui/admin/settings-view';

export const generateMetadata = () => adminMetadata((texts) => texts.navigation.admin.settings);

export default async function Page({ searchParams }: { searchParams: Promise<{ party?: string | string[]; error?: string | string[] }> }) {
  await requireAdmin();
  const features = readEnabledFeatures().then((enabled) => [...enabled], (cause: unknown) => {
    console.error('Could not load the switched-off features:', cause);
    return null;
  });
  const [{ party, error }, partyName, enabledKeys] = await Promise.all([searchParams, readPartyName(), features]);
  const partyStatus = party === 'saved' || party === 'invalid' ? party : undefined;
  return (
    <AdminFrame current="settings">
      <SettingsView texts={(await currentTexts()).admin.settings} partyName={partyName} enabledFeatures={enabledKeys} partyStatus={partyStatus} failure={parseFormFailure(error)} />
    </AdminFrame>
  );
}
