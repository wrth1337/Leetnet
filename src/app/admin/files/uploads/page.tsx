import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { parseFormFailure } from '@/domain/form-failure';
import { formatTableTime } from '@/domain/time-format';
import { loadUploadMaxFileMb } from '@/server/files/upload-admin';
import { listAllOpenUploads } from '@/server/files/uploads';
import { OpenUploadsView } from '@/ui/admin/open-uploads-view';
import { currentLanguage } from '@/app/language-http';

export const generateMetadata = () => adminMetadata((texts) => texts.adminContent.uploads.title);

export default async function Page(
  { searchParams }: { searchParams: Promise<{ limit?: string | string[]; error?: string | string[] }> },
) {
  const account = await requireAdmin();
  const language = await currentLanguage();
  const [{ limit: status, error: failure }, uploads, maxFileMb] = await Promise.all([
    searchParams,
    listAllOpenUploads(account).catch((error: unknown) => {
      console.error('Could not load the open uploads for the admin view:', error);
      return null;
    }),
    loadUploadMaxFileMb(account).catch((error: unknown) => {
      console.error('Could not load the upload limit for the admin view:', error);
      return null;
    }),
  ]);
  return (
    <AdminFrame current="files">
      <OpenUploadsView maxFileMb={maxFileMb === 'forbidden' ? null : maxFileMb}
        status={status === 'saved' || status === 'invalid' ? status : undefined} failure={parseFormFailure(failure)}
        uploads={Array.isArray(uploads) ? uploads.map(({ lastActivityAt, ...upload }) => ({
        ...upload, lastActivityAt: lastActivityAt.toISOString(), lastActivity: formatTableTime(language, lastActivityAt),
      })) : null} />
    </AdminFrame>
  );
}
