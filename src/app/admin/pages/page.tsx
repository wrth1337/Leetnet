import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { parseFormFailure } from '@/domain/form-failure';
import { formatTableTime } from '@/domain/time-format';
import { listPagesForAdmin } from '@/server/pages';
import { PagesView } from '@/ui/admin/pages-view';
import { currentLanguage } from '@/app/language-http';

export const generateMetadata = () => adminMetadata((texts) => texts.navigation.admin.pages);

export default async function Page({ searchParams }: { searchParams: Promise<{ navigation?: string | string[]; order?: string | string[]; error?: string | string[] }> }) {
  await requireAdmin();
  const language = await currentLanguage();
  const [{ navigation, order, error }, pages] = await Promise.all([
    searchParams,
    listPagesForAdmin(language).catch((error: unknown) => {
      console.error('Could not load the pages for the admin view:', error);
      return null;
    }),
  ]);
  const status = (value: unknown) => (value === 'saved' ? value : undefined);
  // One flat list with the subpages right after their parent.
  const rows = pages?.flatMap(({ subpages, ...page }) => [
    { ...page, parentTitle: null, subpageTitles: subpages.map((subpage) => subpage.title) },
    ...subpages.map((subpage) => ({ ...subpage, parentTitle: page.title, subpageTitles: [] })),
  ]).map((row) => ({ ...row, updatedAt: formatTableTime(language, row.updatedAt) })) ?? null;
  return (
    <AdminFrame current="pages">
      <PagesView pages={rows} navigationStatus={status(navigation)} orderStatus={status(order)} failure={parseFormFailure(error)} />
    </AdminFrame>
  );
}
