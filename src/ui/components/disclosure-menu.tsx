'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

const focusableItems = 'a[href], button:not(:disabled)';

// A button that opens a list of links and buttons. `children` are the <li> items.
// A `floating` list is placed against the window, so a scrolling container cannot clip it.
export function DisclosureMenu({ label, accessibleName, current = false, className = '', buttonClassName = '', floating = false, children }: {
  label: ReactNode;
  accessibleName?: string;
  current?: boolean;
  className?: string;
  buttonClassName?: string;
  floating?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const focusAfterOpen = useRef<'first' | 'last' | null>(null);
  const listId = useId();

  function items() {
    return Array.from(list.current?.querySelectorAll<HTMLElement>(focusableItems) ?? []);
  }

  useEffect(() => {
    if (!open) return;
    if (focusAfterOpen.current) {
      const entries = items();
      entries[focusAfterOpen.current === 'first' ? 0 : entries.length - 1]?.focus();
      focusAfterOpen.current = null;
    }
    function closeOnOutsidePointer(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [open]);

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
  }, [open, floating]);

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const onButton = event.target === button.current;
    if (onButton && (event.key === 'Home' || event.key === 'End')) return;
    event.preventDefault();
    if (!open) {
      focusAfterOpen.current = event.key === 'ArrowUp' ? 'last' : 'first';
      setOpen(true);
      return;
    }
    const entries = items();
    const index = entries.indexOf(event.target as HTMLElement);
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? entries.length - 1
        : event.key === 'ArrowDown' ? (index + 1) % entries.length
          : index <= 0 ? entries.length - 1 : index - 1;
    entries[next]?.focus();
  }

  return (
    <div
      ref={root}
      className={`disclosure ${className}`.trim()}
      onKeyDown={handleKeyDown}
      // Clicks outside are handled by the pointer listener; this covers tabbing away.
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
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
        onClickCapture={(event) => {
          if (!(event.target as Element).closest('button[type="button"]')) return;
          setOpen(false);
          button.current?.focus();
        }}
      >
        {children}
      </ul>
    </div>
  );
}
