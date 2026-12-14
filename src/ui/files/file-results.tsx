'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  filesPerView, maxFilesPerRequest, type CatalogFile, type FileListPage, type FileSort, type VisibleCategory,
} from '@/domain/file-catalog';
import { Button } from '@/ui/components/button';
import { EmptyState } from '@/ui/components/empty-state';
import { Skeleton } from '@/ui/components/skeleton';
import { Notice } from '@/ui/components/notice';
import { useTexts } from '@/ui/i18n/language-provider';
import { FileTable } from './file-table';
import { useFiles } from './files-context';

type Source = { categoryId: string } | { search: string };

type List = {
  status: 'loading' | 'ready' | 'failed';
  // The sort the rows and the mark came from; '' before anything is loaded.
  sortId: string;
  files: CatalogFile[];
  // The mark of the following page; null at the end.
  next: string | null;
  total: number;
  // Loading the following page failed.
  moreFailed: boolean;
  // Loading the list again failed; what is shown may be out of date.
  refreshFailed: boolean;
  loadingMore: boolean;
};

const loadingList: List = { status: 'loading', sortId: '', files: [], next: null, total: 0, moreFailed: false, refreshFailed: false, loadingMore: false };

async function fetchPage(source: Source, sort: FileSort, limit: number, after: string | null, signal: AbortSignal): Promise<FileListPage> {
  const params = new URLSearchParams('categoryId' in source ? { category: source.categoryId } : { q: source.search });
  params.set('sort', sort.key);
  params.set('dir', sort.direction);
  params.set('limit', String(limit));
  if (after) params.set('after', after);
  const response = await fetch(`/files/list?${params}`, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) {
    // Reading the answer to its end lets the request finish.
    await response.arrayBuffer().catch(() => null);
    throw new Error(`The file list answered ${response.status}.`);
  }
  return await response.json() as FileListPage;
}

// The files of a category or of a search, loaded from the server page by page in the chosen sort. Another category,
// search or sort starts over; a change in the file area loads what is shown again without leaving it.
export function FileResults({ caption, source, categories, empty }: {
  caption: string;
  source: Source;
  categories?: readonly VisibleCategory[];
  // Shown when the source has no files at all.
  empty: ReactNode;
}) {
  const t = useTexts().files;
  const { sort, reloadKey } = useFiles();
  const [list, setList] = useState(loadingList);
  // The caller gives another `key` for another category or search, which starts over. Another sort keeps the rows
  // (and the focus on the column head) until the new order arrives.
  const sortId = `${sort.key}|${sort.direction}`;
  const key = `${'categoryId' in source ? `c${source.categoryId}` : `q${source.search}`}|${sortId}`;
  const loaded = useRef(list);
  loaded.current = list;
  const currentKey = useRef(key);
  currentKey.current = key;
  const [attempt, setAttempt] = useState(0);
  const sourceKey = 'categoryId' in source ? source.categoryId : source.search;
  const isCategory = 'categoryId' in source;

  useEffect(() => {
    const controller = new AbortController();
    const current: Source = isCategory ? { categoryId: sourceKey } : { search: sourceKey };
    // What is already shown is loaded again as far as one request can, so that "show more" survives a change.
    const limit = loaded.current.sortId !== sortId
      ? filesPerView : Math.min(maxFilesPerRequest, Math.max(filesPerView, loaded.current.files.length));
    fetchPage(current, sort, limit, null, controller.signal).then(
      (page) => setList({ status: 'ready', sortId, files: page.files, next: page.next, total: page.total ?? page.files.length, moreFailed: false, refreshFailed: false, loadingMore: false }),
      (error: unknown) => {
        if (controller.signal.aborted) return;
        console.error('Could not load the files:', error);
        setList((previous) => previous.status === 'ready' ? { ...previous, refreshFailed: true } : { ...loadingList, status: 'failed' });
      },
    );
    return () => controller.abort();
  }, [isCategory, sourceKey, sort, sortId, reloadKey, attempt]);

  function showMore() {
    if (!list.next) return;
    setList({ ...list, loadingMore: true, moreFailed: false });
    const current: Source = isCategory ? { categoryId: sourceKey } : { search: sourceKey };
    const requested = key;
    fetchPage(current, sort, filesPerView, list.next, new AbortController().signal).then(
      (page) => setList((previous) => {
        // The list was started over meanwhile.
        if (currentKey.current !== requested) return previous;
        const known = new Set(previous.files.map((file) => file.id));
        return { ...previous, files: [...previous.files, ...page.files.filter((file) => !known.has(file.id))], next: page.next, loadingMore: false };
      }),
      (error: unknown) => {
        console.error('Could not load more files:', error);
        if (currentKey.current !== requested) return;
        setList((previous) => ({ ...previous, loadingMore: false, moreFailed: true }));
      },
    );
  }

  if (list.status === 'loading') return <Skeleton rows={6} className="files-skeleton" label={t.content.loading} />;
  if (list.status === 'failed') {
    return (
      <EmptyState kind="error" className="files-empty"
        action={<Button type="button" onClick={() => { setList(loadingList); setAttempt(attempt + 1); }}>{t.content.retry}</Button>}>
        {t.content.loadFailed}
      </EmptyState>
    );
  }
  const left = list.total - list.files.length;
  return (
    <>
      {list.refreshFailed && (
        <div className="files-more">
          <Notice kind="error">{t.content.loadFailed}</Notice>
          <Button type="button" onClick={() => { setList({ ...list, refreshFailed: false }); setAttempt(attempt + 1); }}>{t.content.retry}</Button>
        </div>
      )}
      {list.files.length === 0 ? empty : (
        <div className="files-scroll">
          <FileTable caption={caption} files={list.files} categories={categories} />
          {(list.next || list.moreFailed) && (
            <div className="files-more">
              {list.moreFailed && <Notice kind="error">{t.content.loadFailed}</Notice>}
              {/* The mark of another sort fits no longer: nothing to add until the new order is there. */}
              <Button type="button" disabled={list.loadingMore || list.sortId !== sortId} onClick={showMore}>
                {list.moreFailed ? t.content.retry : t.table.showMore(Math.min(filesPerView, Math.max(left, 1)), Math.max(left, 1))}
              </Button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
