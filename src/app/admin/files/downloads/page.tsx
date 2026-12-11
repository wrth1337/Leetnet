import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { parseFormFailure } from '@/domain/form-failure';
import { loadDownloadLimits } from '@/server/files/download-admin';
import { DownloadsView } from '@/ui/admin/downloads-view';

export const generateMetadata = () => adminMetadata((texts) => texts.adminContent.filesTabs.downloads);

export default async function Page(
  { searchParams }: { searchParams: Promise<{ limits?: string | string[]; error?: string | string[] }> },
) {
  const account = await requireAdmin();
  const [{ limits: status, error }, limits] = await Promise.all([searchParams, loadDownloadLimits(account).catch((reason: unknown) => {
    console.error('Could not load the download limits for the admin view:', reason);
    return null;
  })]);
  return (
    <AdminFrame current="files">
      <DownloadsView limits={limits === 'forbidden' ? null : limits}
        status={status === 'saved' || status === 'invalid' ? status : undefined} failure={parseFormFailure(error)} />
    </AdminFrame>
  );
}
