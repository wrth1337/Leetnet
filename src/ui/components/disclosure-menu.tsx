'use client';

import { useId, useLayoutEffect, useState, type ReactNode } from 'react';
import { useDisclosure } from './use-disclosure';

// A button that opens a list of links and buttons. `children` are the <li> items.
// A `floating` list is placed against the window, so a scrolling container cannot clip it.
export function DisclosureMenu({ label, accessibleName, current = false, className = '', buttonClassName = '', floating = false, lazy = false, onOpen, children }: {
  label: ReactNode;
  accessibleName?: string;
  current?: boolean;
  className?: string;
  buttonClassName?: string;
  floating?: boolean;
  // Renders the items from the first opening on; for long lists of menus, where unopened ones would weigh the page.
  lazy?: boolean;
  onOpen?: () => void;
  children: ReactNode;
}) {
  const { open, setOpen, close, button, container: list, rootProps } = useDisclosure<HTMLUListElement>(onOpen);
  const listId = useId();
  // Kept after closing: an item acts during the click that closes the menu, so it must not vanish with it.
  const [opened, setOpened] = useState(false);
  if (open && !opened) setOpened(true);

  useLayoutEffect(() => {
    if (!open || !floating) return;
    // Below the button, or above it when there is no room; never outside the window sideways.
    function place() {
      const menu = list.current;
      const anchor = button.current?.getBoundingClientRect();
      if (!menu || !anchor) return;
      const below = anchor.bottom + 6;
      const above = anchor.top - 6 - menu.offsetHeight;
      menu.style.left = `${Math.max(8, Math.min(anchor.left, document.documentElement.clientWidth - menu.offsetWidth - 8))}px`;
      menu.style.top = `${below + menu.offsetHeight > window.innerHeight && above >= 0 ? above : below}px`;
    }
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, floating, list, button]);

  return (
    <div className={`disclosure ${className}`.trim()} {...rootProps}>
      <button
        ref={button}
        type="button"
        className={`disclosure-button ${buttonClassName}`.trim()}
        aria-expanded={open}
        aria-controls={listId}
        aria-label={accessibleName}
        data-current={current || undefined}
        onClick={() => setOpen(!open)}
      >
        {label}
        <span className="disclosure-caret" aria-hidden="true" />
      </button>
      <ul
        ref={list}
        id={listId}
        className={floating ? 'disclosure-list disclosure-list-floating' : 'disclosure-list'}
        hidden={!open}
        // A plain button acts in place and may open a dialog: close first, so the focus comes back to the menu button.
        // The same for a link: a download keeps the page open, and so does a link to the current one.
        onClickCapture={(event) => {
          // An item that only shows more of the menu keeps it open.
          const item = (event.target as Element).closest('button[type="button"], a[href]');
          if (!item || item.hasAttribute('data-keep-open')) return;
          close();
        }}
      >
        {lazy && !opened ? null : children}
      </ul>
    </div>
  );
}
