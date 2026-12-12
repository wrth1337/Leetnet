'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { EmptyState } from '@/ui/components/empty-state';
import { SearchField } from '@/ui/components/search-field';
import { useTexts } from '@/ui/i18n/language-provider';
import { Column, LoadFailed } from './category-content';
import { FileResults } from './file-results';
import { useFiles } from './files-context';

// The search lives in the address (?q=…), so that reloading and going back keep it.
const useSearchQuery = () => useSearchParams().get('q') ?? '';

export function FileSearchField() {
  const t = useTexts().files;
  const query = useSearchQuery();
  const pathname = usePathname();
  // The field shows what was typed right away; the address follows, and wins when it changes by navigating.
  const [text, setText] = useState(query);
  const [seen, setSeen] = useState(query);
  if (query !== seen) {
    setSeen(query);
    setText(query);
  }

  function search(value: string) {
    setText(value);
    // Replaced, not pushed: typing must not fill the history. The list asks the server again for what was typed.
    window.history.replaceState(null, '', value ? `${pathname}?${new URLSearchParams({ q: value })}` : pathname);
  }

  return (
    <SearchField id="files-search" label={t.search.label} value={text}
      onChange={(event) => search(event.target.value)}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        search('');
      }} />
  );
}

// While there is a query, the results of all visible categories replace the open category.
export function SearchOrCategory({ children }: { children: ReactNode }) {
  const query = useSearchQuery().trim();
  return query ? <SearchResults query={query} /> : children;
}

// The server is asked once typing pauses, not for every key.
const searchDelayMs = 250;

function SearchResults({ query }: { query: string }) {
  const t = useTexts().files;
  const { categories } = useFiles();
  const [settled, setSettled] = useState(query);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(query), searchDelayMs);
    return () => clearTimeout(timer);
  }, [query]);
  return (
    <Column narrowView="search">
      <div className="files-head">
        <div className="files-head-title">
          <h2>{t.search.results(query)}</h2>
        </div>
      </div>
      {categories === null
        ? <LoadFailed />
        : (
          <FileResults key={settled} caption={t.search.results(settled)} source={{ search: settled }} categories={categories}
            empty={<EmptyState role="status" className="files-empty">{t.search.none(settled)}</EmptyState>} />
        )}
    </Column>
  );
}
