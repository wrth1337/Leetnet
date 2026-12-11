import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { hasSwitchableGrants } from '@/domain/group-protection';
import { listCategories, readStorageUsage } from '@/server/files/categories';
import { currentLanguage } from '@/app/language-http';
import { listManagedGroups } from '@/server/group-management';
import { CategoriesView } from '@/ui/admin/categories-view';

export const generateMetadata = () => adminMetadata((texts) => texts.navigation.admin.files);

export default async function Page() {
  await requireAdmin();
  const [data, storage] = await Promise.all([
    Promise.all([listCategories(), listManagedGroups(await currentLanguage())]).catch((error: unknown) => {
      console.error('Could not load the categories for the admin view:', error);
      return null;
    }),
    // The categories stay manageable when only the storage cannot be read.
    readStorageUsage().catch((error: unknown) => {
      console.error('Could not read the usage of the file storage:', error);
      return null;
    }),
  ]);
  return (
    <AdminFrame current="files" split>
      <CategoriesView storage={storage} data={data && {
        categories: data[0],
        // Only groups that can get a grant, and nothing about their members.
        groups: data[1].filter((group) => hasSwitchableGrants(group.role)).map(({ id, name, color }) => ({ id, name, color })),
      }} />
    </AdminFrame>
  );
}
