'use client';

import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { summarizeCategory, type VisibleCategory } from '@/domain/file-catalog';
import { formatFileCount, formatFileSize } from '@/domain/file-size';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { EmptyState } from '@/ui/components/empty-state';
import { BackIcon } from '@/ui/icons';
import { useDropTarget } from './drop-target';
import { FileTable } from './file-table';
import { useFiles } from './files-context';
import { UploadButton } from './upload-button';
import { UploadPanel } from './upload-panel';
import { AppLink } from '@/ui/components/app-link';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

// The right column. `narrowView="list"`: narrow screens show the category list instead of this column.
// With a `category` the account may upload to, files can be dropped anywhere above the upload panel.
export function Column({ narrowView, category, children }: {
  narrowView?: 'list' | 'search';
  category?: VisibleCategory;
  children: ReactNode;
}) {
  const t = useTexts().files;
  const { dropping, handlers } = useDropTarget(category);
  const { isOpening } = useFiles();
  return (
    // While a category is opening, narrow screens already show this column.
    <section className="files-content" aria-label={t.content.label} data-narrow-view={isOpening ? undefined : narrowView}>
      {/* Hidden, not removed: the link that is being followed may be in here. */}
      <div className="files-drop-area" hidden={isOpening} data-dropping={dropping || undefined} {...handlers}>
        {children}
        {dropping && (
          <div className="files-drop-hint"><p>{t.categories.dropHere(category!.name)}</p></div>
        )}
      </div>
      {isOpening && (
        <>
          <div className="files-empty-head">
            <BackLink />
          </div>
          <p className="files-loading" role="status">{t.content.loading}</p>
        </>
      )}
      <UploadPanel />
    </section>
  );
}

export function LoadFailed() {
  const t = useTexts().files;
  const router = useRouter();
  return (
    <EmptyState kind="error" className="files-empty"
      action={<Button type="button" onClick={() => router.refresh()}>{t.content.retry}</Button>}>
      {t.content.loadFailed}
    </EmptyState>
  );
}

// Only shown on narrow screens, where the categories and the files are separate views.
function BackLink() {
  const t = useTexts().files;
  return (
    <AppLink className="button button-ghost icon-button files-back" href="/files" aria-label={t.content.back}>
      <BackIcon />
    </AppLink>
  );
}

function Unavailable({ narrowView, lost }: { narrowView?: 'list'; lost: boolean }) {
  const t = useTexts().files;
  return (
    <Column narrowView={narrowView}>
      <div className="files-empty-head">
        <BackLink />
      </div>
      <EmptyState kind="forbidden" role="status" className="files-empty">
        {lost ? t.categories.lostAccess : t.server.categoryUnknown}
      </EmptyState>
    </Column>
  );
}

export function CategoryUnavailable() {
  const { openId, wasVisible } = useFiles();
  return <Unavailable lost={openId !== undefined && wasVisible(openId)} />;
}

export function CategoryContent({ id, narrowView }: { id: string; narrowView?: 'list' }) {
  const language = useLanguage();
  const t = useTexts().files;
  const { categories, files } = useFiles();
  // A failed load says nothing about the account's access.
  if (categories === null) {
    return (
      <Column narrowView={narrowView}>
        <div className="files-empty-head">
          <BackLink />
        </div>
        <LoadFailed />
      </Column>
    );
  }
  const category = categories.find((candidate) => candidate.id === id);
  if (!category) return <Unavailable narrowView={narrowView} lost />;
  const { fileCount, totalBytes } = summarizeCategory(files, id);
  const mayUpload = category.access === 'upload';
  return (
    <Column narrowView={narrowView} category={category}>
      <div className="files-head">
        <BackLink />
        <div className="files-head-title">
          <h2>{category.name}</h2>
          <p>{formatFileCount(language, fileCount)} · {formatFileSize(language, totalBytes)}</p>
        </div>
        {mayUpload ? <UploadButton target={category} /> : <Badge>{t.categories.downloadOnly}</Badge>}
      </div>
      {fileCount === 0
        ? (
          <EmptyState role="status" className="files-empty" action={mayUpload ? <UploadButton target={category} variant="secondary" /> : undefined}>
            {mayUpload ? t.categories.emptyCanUpload : t.categories.empty}
          </EmptyState>
        )
        : (
          <div className="files-scroll">
            <FileTable key={id} caption={t.categories.filesIn(category.name)} files={files.filter((file) => file.categoryId === id)} />
          </div>
        )}
    </Column>
  );
}

// /files shows the first visible category without changing the address.
export function FirstCategory() {
  const t = useTexts().files;
  const { categories, openId } = useFiles();
  if (openId === undefined) {
    return (
      <Column narrowView="list">
        {categories === null
          ? <LoadFailed />
          : <EmptyState className="files-empty">{t.categories.pickOne}</EmptyState>}
      </Column>
    );
  }
  return <CategoryContent id={openId} narrowView="list" />;
}
