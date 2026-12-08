import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { ContentEditor } from '@/ui/content-editor';
import { adminCrumbs } from '@/ui/admin/admin-header';

export const generateMetadata = () => adminMetadata('Neue Ankündigung');

export default async function Page() {
  await requireAdmin();
  return (
    <AdminFrame current="announcements">
      <ContentEditor kind="announcement" crumbs={adminCrumbs('announcements')} cancelHref="/admin/announcements" />
    </AdminFrame>
  );
}
