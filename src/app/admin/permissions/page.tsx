import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { categoryAccessLabel, categoryGrantsOfGroup } from '@/domain/category-grants';
import { roomAccessLabel, roomGrantsOfGroup } from '@/domain/room-grants';
import { listManagedRooms } from '@/server/chat/rooms';
import { listCategories } from '@/server/files/categories';
import { listManagedGroups } from '@/server/group-management';
import { AdminHeader } from '@/ui/admin/admin-header';
import { PermissionsMatrix } from '@/ui/admin/permissions-matrix';
import { PermissionsTabs } from '@/ui/admin/permissions-tabs';
import { ResourceGrants } from '@/ui/admin/resource-grants';

export const generateMetadata = () => adminMetadata('Rechte');

export default async function Page() {
  await requireAdmin();
  const [groups, rooms, categories] = await Promise.all([
    listManagedGroups().catch((error: unknown) => {
      console.error('Could not load the groups for the admin view:', error);
      return null;
    }),
    listManagedRooms().catch((error: unknown) => {
      console.error('Could not load the rooms for the admin view:', error);
      return null;
    }),
    listCategories().catch((error: unknown) => {
      console.error('Could not load the categories for the admin view:', error);
      return null;
    }),
  ]);
  return (
    <AdminFrame current="permissions">
      <div className="admin-head">
        <AdminHeader view="permissions" />
        <PermissionsTabs current="overview" />
      </div>
      <PermissionsMatrix groups={groups} />
      <ResourceGrants data={groups && rooms && categories && {
        groups,
        columns: [{
          key: 'chat-rooms',
          label: 'Chaträume',
          byGroup: new Map(groups.map((group) => [
            group.id,
            roomGrantsOfGroup(rooms, group.id).map(({ id, name, access }) => ({ id, name, rights: roomAccessLabel(access) })),
          ])),
        }, {
          key: 'file-categories',
          label: 'Dateiablage',
          byGroup: new Map(groups.map((group) => [
            group.id,
            categoryGrantsOfGroup(categories, group.id)
              .map(({ id, name, access }) => ({ id, name, rights: categoryAccessLabel(access) })),
          ])),
        }],
      }} />
    </AdminFrame>
  );
}
