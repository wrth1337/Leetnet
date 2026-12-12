'use client';

import { usePathname } from 'next/navigation';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { defaultFileSort, type FileSort, type VisibleCategory } from '@/domain/file-catalog';

type Files = {
  // null: loading them failed.
  categories: readonly VisibleCategory[] | null;
  // Counts up whenever the lists of files have to be loaded again, because something changed.
  reloadKey: number;
  reload: () => void;
  // The category of the address; at /files the first one that was visible.
  openId: string | undefined;
  // Whether this account saw the category since it opened the file area.
  wasVisible: (id: string) => boolean;
  // Kept while changing categories; also orders search results.
  sort: FileSort;
  setSort: (sort: FileSort) => void;
  // Admins may move files.
  isAdmin: boolean;
  // A category is being opened and its files are not there yet.
  isOpening: boolean;
  setOpening: (id: string | null) => void;
};

const FilesContext = createContext<Files>({
  categories: null, reloadKey: 0, reload: () => {}, openId: undefined, wasVisible: () => false, sort: defaultFileSort, setSort: () => {}, isAdmin: false,
  isOpening: false, setOpening: () => {},
});

export const useFiles = () => useContext(FilesContext);

export const categoryAddress = (id: string) => `/files/categories/${id}`;

export function FilesProvider({ categories, isAdmin, children }: {
  categories: readonly VisibleCategory[] | null;
  isAdmin: boolean;
  children: ReactNode;
}) {
  const [sort, setSort] = useState(defaultFileSort);
  const [opening, setOpening] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  // Stable, because effects that load again depend on it.
  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  const pathname = usePathname();
  const first = categories?.[0]?.id;
  // /files keeps showing the same category when admins reorder them, and says so when its access ends.
  const [defaultId, setDefaultId] = useState(first);
  if (defaultId === undefined && first !== undefined) setDefaultId(first);
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set(categories?.map(({ id }) => id)));
  if (categories?.some(({ id }) => !seen.has(id))) setSeen(new Set([...seen, ...categories.map(({ id }) => id)]));

  const openId = pathname === '/files' ? defaultId : pathname.match(/^\/files\/categories\/([^/]+)/)?.[1];
  // The address changes together with the content, so the hint never covers the category that has arrived.
  const isOpening = opening !== null && pathname !== categoryAddress(opening);
  const wasVisible = (id: string) => seen.has(id);
  const value = { categories, reloadKey, reload, openId, wasVisible, sort, setSort, isAdmin, isOpening, setOpening };
  return <FilesContext value={value}>{children}</FilesContext>;
}
