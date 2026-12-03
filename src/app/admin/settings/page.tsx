import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { parseFormFailure } from '@/domain/form-failure';
import { readPartyName } from '@/server/party-name';
import { SettingsView } from '@/ui/admin/settings-view';

export const generateMetadata = () => adminMetadata('Einstellungen');

export default async function Page({ searchParams }: { searchParams: Promise<{ party?: string | string[]; error?: string | string[] }> }) {
  await requireAdmin();
  const [{ party, error }, partyName] = await Promise.all([searchParams, readPartyName()]);
  const partyStatus = party === 'saved' || party === 'invalid' ? party : undefined;
  return (
    <AdminFrame current="settings">
      <SettingsView partyName={partyName} partyStatus={partyStatus} failure={parseFormFailure(error)} />
    </AdminFrame>
  );
}
