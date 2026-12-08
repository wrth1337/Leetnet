import { cache } from 'react';
import { notFound } from 'next/navigation';
import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { listParentOptions, readPageForEditor } from '@/server/pages';
import { notFoundTitle } from '@/app/status-titles';
import { ContentEditor } from '@/ui/content-editor';
import { adminCrumbs } from '@/ui/admin/admin-header';

const loadPage = cache(readPageForEditor);

export function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return adminMetadata(async () => await loadPage((await params).id) ? 'Seite bearbeiten' : notFoundTitle);
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const page = await loadPage((await params).id);
  if (!page) notFound();
  return (
    <AdminFrame current="pages">
      <ContentEditor kind="page" content={{ id: page.id, title: page.title, body: page.body }} crumbs={adminCrumbs('pages')} cancelHref="/admin/pages"
        hierarchy={{ options: await listParentOptions(page.id), parentId: page.parentId, hasSubpages: page.hasSubpages, inNavigation: page.inNavigation }} />
    </AdminFrame>
  );
}
