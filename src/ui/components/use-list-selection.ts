'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, type MouseEvent } from 'react';

// A list next to the detail of one entry (docs/design-system.md, "Lists with a detail panel"). The chosen entry is
// in the address, so reloading and "back" work. A plain click switches in place without reloading; the focus
// moves into the detail and, when it closes, back to the row it came from.
export function useListSelection<T extends { id: string }>(items: readonly T[], listHref: string, parameter = 'id') {
  const requestedId = useSearchParams().get(parameter);
  const selected = items.find((item) => item.id === requestedId) ?? null;
  const selectedId = selected?.id ?? null;
  const hrefOf = (id: string) => `${listHref}?${parameter}=${encodeURIComponent(id)}`;
  const listRef = useRef<HTMLUListElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const previous = useRef(selectedId);
  useEffect(() => {
    const before = previous.current;
    previous.current = selectedId;
    if (before === selectedId) return;
    if (selectedId !== null) {
      headingRef.current?.focus();
      return;
    }
    const row = listRef.current?.querySelector<HTMLElement>(`a[href="${listHref}?${parameter}=${before}"]`);
    (row ?? listRef.current)?.focus();
  }, [selectedId, listHref, parameter]);

  const open = (href: string) => window.history.pushState(null, '', href);
  // Modified clicks keep their browser meaning, such as opening a new tab.
  function follow(event: MouseEvent<HTMLAnchorElement>, href: string) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    open(href);
  }

  return {
    selected,
    listRef,
    headingRef,
    // Props of one row's link.
    rowLink: (id: string) => ({ href: hrefOf(id), onClick: (event: MouseEvent<HTMLAnchorElement>) => follow(event, hrefOf(id)) }),
    // Props of the link or button that closes the detail.
    back: { href: listHref, onClick: (event: MouseEvent<HTMLAnchorElement>) => follow(event, listHref) },
    select: (id: string) => open(hrefOf(id)),
    close: () => open(listHref),
  };
}
