import { AdminFrame } from '@/app/admin/admin-frame';
import { currentLanguage } from '@/app/language-http';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { listManagedGroups } from '@/server/group-management';
import { listParticipants } from '@/server/participants';
import { ParticipantsView } from '@/ui/admin/participants-view';

export const generateMetadata = () => adminMetadata((texts) => texts.navigation.admin.participants);

export default async function Page() {
  const account = await requireAdmin();
  const language = await currentLanguage();
  const data = await Promise.all([listParticipants(), listManagedGroups(language)]).catch((error: unknown) => {
    console.error('Could not load the participants for the admin view:', error);
    return null;
  });
  return (
    <AdminFrame current="participants" split>
      <ParticipantsView currentAccountId={account.id} data={data && {
        participants: data[0],
        // Names and protection of the groups; the memberships are part of the participants.
        groups: data[1].map(({ id, name, color, role }) => ({ id, name, color, role })),
      }} />
    </AdminFrame>
  );
}
