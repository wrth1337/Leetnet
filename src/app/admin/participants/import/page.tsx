import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { ParticipantImportView } from '@/ui/admin/participant-import-view';

export const generateMetadata = () => adminMetadata((texts) => texts.admin.import.title);

export default async function Page() {
  await requireAdmin();
  return (
    <AdminFrame current="participants">
      <ParticipantImportView />
    </AdminFrame>
  );
}
