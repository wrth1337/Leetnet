import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { formatTableTime } from '@/domain/time-format';
import { listAllOpenUploads } from '@/server/files/uploads';
import { OpenUploadsView } from '@/ui/admin/open-uploads-view';
import { currentLanguage } from '@/app/language-http';

export const generateMetadata = () => adminMetadata((texts) => texts.adminContent.uploads.title);

export default async function Page() {
  const account = await requireAdmin();
  const language = await currentLanguage();
  const uploads = await listAllOpenUploads(account).catch((error: unknown) => {
    console.error('Could not load the open uploads for the admin view:', error);
    return null;
  });
  return (
    <AdminFrame current="files">
      <OpenUploadsView uploads={Array.isArray(uploads) ? uploads.map(({ lastActivityAt, ...upload }) => ({
        ...upload, lastActivityAt: lastActivityAt.toISOString(), lastActivity: formatTableTime(language, lastActivityAt),
      })) : null} />
    </AdminFrame>
  );
}
