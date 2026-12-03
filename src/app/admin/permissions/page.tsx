import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { roomAccessLabel, roomGrantsOfGroup } from '@/domain/room-grants';
import { listManagedRooms } from '@/server/chat/rooms';
import { listManagedGroups } from '@/server/group-management';
import { PermissionsMatrix } from '@/ui/admin/permissions-matrix';
import { PermissionsTabs } from '@/ui/admin/permissions-tabs';
import { ResourceGrants } from '@/ui/admin/resource-grants';

export const generateMetadata = () => adminMetadata('Rechte');

export default async function Page() {
  await requireAdmin();
  const [groups, rooms] = await Promise.all([
    listManagedGroups().catch((error: unknown) => {
      console.error('Could not load the groups for the admin view:', error);
      return null;
    }),
    listManagedRooms().catch((error: unknown) => {
      console.error('Could not load the rooms for the admin view:', error);
      return null;
    }),
  ]);
  return (
    <AdminFrame current="permissions">
      <PermissionsTabs current="overview" />
      <PermissionsMatrix groups={groups} />
      <ResourceGrants data={groups && rooms && {
        groups,
        columns: [{
          key: 'chat-rooms',
          label: 'Chaträume',
          byGroup: new Map(groups.map((group) => [
            group.id,
            roomGrantsOfGroup(rooms, group.id).map(({ id, name, access }) => ({ id, name, rights: roomAccessLabel(access) })),
          ])),
        }],
      }} />
    </AdminFrame>
  );
}
