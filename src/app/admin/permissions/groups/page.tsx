import { AdminFrame } from '@/app/admin/admin-frame';
import { currentLanguage } from '@/app/language-http';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { listManagedGroups } from '@/server/group-management';
import { listParticipants } from '@/server/participants';
import { GroupsView } from '@/ui/admin/groups-view';
import { PermissionsTabs } from '@/ui/admin/permissions-tabs';

export const generateMetadata = () => adminMetadata((texts) => texts.admin.groups.groups);

export default async function Page() {
  await requireAdmin();
  const language = await currentLanguage();
  const [groups, participants] = await Promise.all([
    listManagedGroups(language).catch((error: unknown) => {
      console.error('Could not load the groups for the admin view:', error);
      return null;
    }),
    listParticipants().catch((error: unknown) => {
      console.error('Could not load the participants for the admin view:', error);
      return null;
    }),
  ]);
  return (
    <AdminFrame current="permissions" split>
      <GroupsView tabs={<PermissionsTabs current="groups" />} groups={groups} participants={participants} />
    </AdminFrame>
  );
}
