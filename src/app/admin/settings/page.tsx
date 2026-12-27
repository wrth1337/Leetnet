import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { parseFormFailure } from '@/domain/form-failure';
import { currentTexts } from '@/app/language-http';
import { readEnabledFeatures } from '@/server/features';
import { readLogoVersion } from '@/server/party-logo';
import { readPartyName } from '@/server/party-name';
import { readTimeZone } from '@/server/time-zone';
import { timeZoneChoices } from '@/domain/time-zone';
import { SettingsView } from '@/ui/admin/settings-view';

export const generateMetadata = () => adminMetadata((texts) => texts.navigation.admin.settings);

export default async function Page({ searchParams }: { searchParams: Promise<{ party?: string | string[]; logo?: string | string[]; zone?: string | string[]; error?: string | string[] }> }) {
  await requireAdmin();
  const features = readEnabledFeatures().then((enabled) => [...enabled], (cause: unknown) => {
    console.error('Could not load the switched-off features:', cause);
    return null;
  });
  const [{ party, logo, zone, error }, partyName, enabledKeys, logoVersion, timeZone] = await Promise.all([searchParams, readPartyName(), features, readLogoVersion(), readTimeZone()]);
  const zoneStatus = zone === 'saved' || zone === 'invalid' ? zone : undefined;
  const partyStatus = party === 'saved' || party === 'invalid' ? party : undefined;
  const logoStatus = logo === 'saved' || logo === 'removed' || logo === 'invalid' || logo === 'too-large' ? logo : undefined;
  return (
    <AdminFrame current="settings">
      <SettingsView texts={(await currentTexts()).admin.settings} partyName={partyName} enabledFeatures={enabledKeys} partyStatus={partyStatus} logoVersion={logoVersion} logoStatus={logoStatus} timeZone={timeZone} timeZones={timeZoneChoices(timeZone)} zoneStatus={zoneStatus} failure={parseFormFailure(error)} />
    </AdminFrame>
  );
}
