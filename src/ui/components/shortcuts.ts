'use client';

import { useEffect, useRef } from 'react';

// The keyboard shortcuts of the whole app (docs/features.md). They listen on the window, after every component:
// a menu or field that used the key itself has called preventDefault.

const textEntry = 'input:not([type=checkbox], [type=radio], [type=button], [type=submit]), textarea, select, '
  + '[contenteditable]:not([contenteditable=false]), [role=combobox]';

// True if the key belongs to the page: not to a field being typed into and not to an open dialog.
function isForThePage(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return false;
  if (event.target instanceof Element && event.target.closest(textEntry)) return false;
  return !document.querySelector('dialog[open]');
}

// "/" focuses the search of the current view, if one is on screen. Fields mark themselves with `data-search-shortcut`.
export function useSearchShortcut() {
  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (event.key !== '/' || !isForThePage(event)) return;
      const field = Array.from(document.querySelectorAll<HTMLElement>('[data-search-shortcut]'))
        .find((element) => element.getClientRects().length > 0);
      if (!field) return;
      event.preventDefault();
      field.focus();
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);
}

// Escape closes a panel, wherever the focus is outside a field. Dialogs and menus come first.
export function useEscape(onEscape: (() => void) | undefined) {
  const latest = useRef(onEscape);
  useEffect(() => { latest.current = onEscape; });
  useEffect(() => {
    function close(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !latest.current || !isForThePage(event)) return;
      event.preventDefault();
      latest.current();
    }
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, []);
}
