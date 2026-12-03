import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { listParentOptions } from '@/server/pages';
import { ContentEditor } from '@/ui/content-editor';

export const generateMetadata = () => adminMetadata('Neue Seite');

export default async function Page() {
  await requireAdmin();
  return (
    <AdminFrame current="pages">
      <ContentEditor kind="page" cancelHref="/admin/pages"
        hierarchy={{ options: await listParentOptions(), parentId: null, hasSubpages: false, inNavigation: false }} />
    </AdminFrame>
  );
}
