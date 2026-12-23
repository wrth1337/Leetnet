import { AdminFrame } from '@/app/admin/admin-frame';
import { currentLanguage } from '@/app/language-http';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { listGroupTags } from '@/server/groups';
import { pollSectionForEditor } from '@/server/polls';
import { ContentEditor } from '@/ui/content-editor';
import { adminCrumbs } from '@/ui/admin/admin-views';

export const generateMetadata = () => adminMetadata((texts) => texts.adminContent.announcements.create);

export default async function Page() {
  await requireAdmin();
  return (
    <AdminFrame current="announcements">
      <ContentEditor kind="announcement" crumbs={adminCrumbs(await currentLanguage(), 'announcements')} cancelHref="/admin/announcements"
        readers={{ groups: await listGroupTags(await currentLanguage()), selected: [] }} poll={await pollSectionForEditor(null)} />
    </AdminFrame>
  );
}
