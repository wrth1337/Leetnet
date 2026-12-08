import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { listParentOptions } from '@/server/pages';
import { ContentEditor } from '@/ui/content-editor';
import { adminCrumbs } from '@/ui/admin/admin-header';

export const generateMetadata = () => adminMetadata('Neue Seite');

export default async function Page() {
  await requireAdmin();
  return (
    <AdminFrame current="pages">
      <ContentEditor kind="page" crumbs={adminCrumbs('pages')} cancelHref="/admin/pages"
        hierarchy={{ options: await listParentOptions(), parentId: null, hasSubpages: false, inNavigation: false }} />
    </AdminFrame>
  );
}
