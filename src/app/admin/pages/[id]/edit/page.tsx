import { cache } from 'react';
import { currentLanguage } from '@/app/language-http';
import { notFound } from 'next/navigation';
import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { currentAccount } from '@/app/auth-http';
import { pageEditorState, readPageForEditor } from '@/server/pages';
import { notFoundTitle } from '@/app/status-titles';
import { ContentEditor } from '@/ui/content-editor';
import { adminCrumbs } from '@/ui/admin/admin-views';

const loadPage = cache(async (id: string) => {
  const account = await currentAccount();
  return account ? readPageForEditor(account, id) : null;
});

export function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return adminMetadata(async (texts) => await loadPage((await params).id) ? texts.adminContent.pages.editTitle : await notFoundTitle());
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const account = await requireAdmin();
  const page = await loadPage((await params).id);
  if (!page) notFound();
  const language = await currentLanguage();
  const state = await pageEditorState(language, account, page);
  return (
    <AdminFrame current="pages">
      <ContentEditor kind="page" content={{ id: page.id, version: page.version, title: state.title, body: state.body, images: state.images }}
        crumbs={adminCrumbs(language, 'pages')} cancelHref="/admin/pages" readers={state.readers} hierarchy={state.hierarchy!} />
    </AdminFrame>
  );
}
