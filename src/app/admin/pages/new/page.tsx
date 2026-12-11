import { AdminFrame } from '@/app/admin/admin-frame';
import { currentLanguage } from '@/app/language-http';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { listGroupTags } from '@/server/groups';
import { listParentOptions } from '@/server/pages';
import { ContentEditor } from '@/ui/content-editor';
import { adminCrumbs } from '@/ui/admin/admin-views';

export const generateMetadata = () => adminMetadata((texts) => texts.adminContent.pages.create);

export default async function Page() {
  await requireAdmin();
  return (
    <AdminFrame current="pages">
      <ContentEditor kind="page" crumbs={adminCrumbs(await currentLanguage(), 'pages')} cancelHref="/admin/pages"
        readers={{ groups: await listGroupTags(await currentLanguage()), selected: [] }}
        hierarchy={{ options: await listParentOptions(), parentId: null, hasSubpages: false, inNavigation: false }} />
    </AdminFrame>
  );
}
