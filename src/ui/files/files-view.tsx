'use client';

import type { ReactNode } from 'react';
import type { VisibleCategory } from '@/domain/file-catalog';
import { useTexts } from '@/ui/i18n/language-provider';
import { CategoryList } from '@/ui/files/category-list';
import { FileActionsProvider } from '@/ui/files/file-actions';
import { FileSearchField, SearchOrCategory } from '@/ui/files/file-search';
import { FileArea } from '@/ui/files/file-area';
import { FilesProvider } from '@/ui/files/files-context';
import { FilesLiveUpdates } from '@/ui/files/files-live-updates';
import type { OpenUpload } from '@/ui/files/uploads';

// The file catalogue: the visible categories on the left, the open category (`children`) on the right.
// Both columns scroll on their own; on narrow screens only one of them is shown (see skins/base/files.css).
export function FilesView({ categories, openUploads, isAdmin, children }: {
  // null: loading it failed.
  categories: readonly VisibleCategory[] | null;
  // The account's unfinished uploads, to continue them.
  openUploads: readonly OpenUpload[];
  isAdmin: boolean;
  children: ReactNode;
}) {
  const t = useTexts().files;
  return (
    <FileArea>
      {/* Every narrow view shows only one column, so the page heading sits above both. */}
      <h1 id="files-title" className="visually-hidden">{t.title}</h1>
      <FilesProvider categories={categories} isAdmin={isAdmin}>
        <FilesLiveUpdates openUploads={openUploads} />
        <FileActionsProvider>
          <section className="files-sidebar" aria-labelledby="files-categories-title">
            <div className="files-sidebar-head">
              <h2 id="files-categories-title">{t.categories.title}</h2>
              <FileSearchField />
            </div>
            <div className="files-categories">
              <CategoryList isAdmin={isAdmin} />
            </div>
          </section>
          <SearchOrCategory>{children}</SearchOrCategory>
        </FileActionsProvider>
      </FilesProvider>
    </FileArea>
  );
}
