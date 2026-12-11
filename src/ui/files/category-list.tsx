'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { summarizeCategory, type VisibleCategory } from '@/domain/file-catalog';
import { formatFileCount } from '@/domain/file-size';
import { Button, ButtonLink } from '@/ui/components/button';
import { EmptyState } from '@/ui/components/empty-state';
import { FilesIcon } from '@/ui/icons';
import { useDropTarget } from './drop-target';
import { categoryAddress, useFiles } from './files-context';
import { ReportOpening } from './report-opening';
import { AppLink } from '@/ui/components/app-link';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

export function CategoryList({ isAdmin }: { isAdmin: boolean }) {
  const t = useTexts().files;
  const { categories } = useFiles();
  const router = useRouter();
  if (categories === null) {
    return (
      <EmptyState kind="error" compact className="files-notice"
        action={<Button type="button" onClick={() => router.refresh()}>{t.content.retry}</Button>}>
        {t.categories.loadFailed}
      </EmptyState>
    );
  }
  if (categories.length === 0) {
    return (
      <EmptyState compact role="status" className="files-notice"
        action={isAdmin ? <ButtonLink href="/admin/files">{t.categories.manage}</ButtonLink> : undefined}>
        {t.categories.none}
      </EmptyState>
    );
  }
  return (
    <ul className="files-category-list">
      {categories.map((category) => <CategoryEntry key={category.id} category={category} />)}
    </ul>
  );
}

function CategoryEntry({ category }: { category: VisibleCategory }) {
  const language = useLanguage();
  const t = useTexts().files;
  const { files, openId } = useFiles();
  const pathname = usePathname();
  // While searching, the results of all categories are shown, so none of them is the open one.
  const searching = !!useSearchParams().get('q')?.trim();
  const { dropping, handlers } = useDropTarget(category);
  return (
    <li>
      <AppLink className="files-category" href={categoryAddress(category.id)}
        aria-current={!searching && category.id === openId ? 'page' : undefined}
        // At /files no address names the category; narrow screens show only the list there, with nothing open.
        data-implicit={pathname === '/files' || undefined}
        data-dropping={dropping || undefined} {...handlers}>
        <ReportOpening id={category.id} />
        <FilesIcon />
        <span className="files-category-name">{category.name}</span>
        <span className="files-category-count">{formatFileCount(language, summarizeCategory(files, category.id).fileCount)}</span>
        {dropping && <span className="files-category-drop">{t.categories.dropHere(category.name)}</span>}
      </AppLink>
    </li>
  );
}
