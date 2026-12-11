import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { categoryAccessLabel, categoryGrantsOfGroup } from '@/domain/category-grants';
import { currentLanguage } from '@/app/language-http';
import { textsFor } from '@/domain/i18n/texts';
import { roomGrantsOfGroup } from '@/domain/room-grants';
import { listManagedRooms } from '@/server/chat/rooms';
import { readEnabledFeatures } from '@/server/features';
import { listCategories } from '@/server/files/categories';
import { listManagedGroups } from '@/server/group-management';
import { listRestrictedPages } from '@/server/pages';
import { AdminHeader } from '@/ui/admin/admin-header';
import { PermissionsMatrix } from '@/ui/admin/permissions-matrix';
import { PermissionsTabs } from '@/ui/admin/permissions-tabs';
import { ResourceGrants } from '@/ui/admin/resource-grants';

export const generateMetadata = () => adminMetadata((texts) => texts.navigation.admin.permissions);

export default async function Page() {
  await requireAdmin();
  const enabled = await readEnabledFeatures();
  const language = await currentLanguage();
  const texts = textsFor(language).admin.permissions;
  const [groups, rooms, categories, pages] = await Promise.all([
    listManagedGroups(language).catch((error: unknown) => {
      console.error('Could not load the groups for the admin view:', error);
      return null;
    }),
    listManagedRooms(language).catch((error: unknown) => {
      console.error('Could not load the rooms for the admin view:', error);
      return null;
    }),
    listCategories().catch((error: unknown) => {
      console.error('Could not load the categories for the admin view:', error);
      return null;
    }),
    listRestrictedPages(language).catch((error: unknown) => {
      console.error('Could not load the restricted pages for the admin view:', error);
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
      <ResourceGrants texts={texts} data={groups && rooms && categories && pages && {
        groups,
        columns: [{
          key: 'chat-rooms',
          label: texts.grants.rooms,
          off: !enabled.has('chat'),
          byGroup: new Map(groups.map((group) => [
            group.id,
            roomGrantsOfGroup(rooms, group.id).map(({ id, name, access }) => ({ id, name, rights: texts.grants.roomAccess[access] })),
          ])),
        }, {
          key: 'file-categories',
          label: texts.grants.files,
          off: !enabled.has('files'),
          byGroup: new Map(groups.map((group) => [
            group.id,
            categoryGrantsOfGroup(categories, group.id)
              .map(({ id, name, access }) => ({ id, name, rights: categoryAccessLabel(language, access) })),
          ])),
        }, {
          key: 'pages',
          label: texts.grants.pages,
          off: !enabled.has('pages'),
          byGroup: new Map(groups.map((group) => [
            group.id,
            pages.filter((page) => page.readers.some((reader) => reader.id === group.id))
              .map(({ id, title }) => ({ id, name: title, rights: texts.grants.read, locked: true })),
          ])),
        }],
      }} />
    </AdminFrame>
  );
}
