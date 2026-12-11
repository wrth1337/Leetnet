import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { parseFormFailure } from '@/domain/form-failure';
import { formatTableTime } from '@/domain/time-format';
import { listAnnouncementsForAdmin } from '@/server/announcements';
import { AnnouncementsView } from '@/ui/admin/announcements-view';
import { currentLanguage } from '@/app/language-http';

export const generateMetadata = () => adminMetadata((texts) => texts.navigation.admin.announcements);

export default async function Page({ searchParams }: { searchParams: Promise<{ change?: string | string[]; error?: string | string[] }> }) {
  await requireAdmin();
  const language = await currentLanguage();
  const [{ change, error }, announcements] = await Promise.all([
    searchParams,
    listAnnouncementsForAdmin(language).catch((error: unknown) => {
      console.error('Could not load the announcements for the admin view:', error);
      return null;
    }),
  ]);
  const changeStatus = change === 'saved' ? change : undefined;
  return (
    <AdminFrame current="announcements">
      <AnnouncementsView
        announcements={announcements?.map((item) => ({ ...item, updatedAt: formatTableTime(language, item.updatedAt) })) ?? null}
        changeStatus={changeStatus}
        failure={parseFormFailure(error)}
      />
    </AdminFrame>
  );
}
