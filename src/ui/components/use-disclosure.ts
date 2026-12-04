'use client';

import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';

const focusableItems = 'a[href], button:not(:disabled)';

// A button that shows a list or panel next to it (DisclosureMenu, NotificationBell). The arrow keys open it and
// move between its links and buttons, Home and End jump to the ends, Escape closes it and gives the focus back to
// the button; a click outside or tabbing away closes it too. `onOpen` runs whenever it opens.
export function useDisclosure<Container extends HTMLElement>(onOpen?: () => void) {
  const [open, setOpenState] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const container = useRef<Container>(null);
  const focusAfterOpen = useRef<'first' | 'last' | null>(null);

  function items() {
    return Array.from(container.current?.querySelectorAll<HTMLElement>(focusableItems) ?? []);
  }

  function setOpen(next: boolean) {
    setOpenState(next);
    if (next) onOpen?.();
  }

  // Closes and returns the focus, e.g. after an item acted in place.
  function close() {
    setOpenState(false);
    button.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    if (focusAfterOpen.current) {
      const entries = items();
      entries[focusAfterOpen.current === 'first' ? 0 : entries.length - 1]?.focus();
      focusAfterOpen.current = null;
    }
    function closeOnOutsidePointer(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpenState(false);
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [open]);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && open) {
      // Surrounding layers (the narrow sidebar) wait for the next press.
      event.preventDefault();
      event.stopPropagation();
      close();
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
    if (entries.length === 0) return;
    const index = entries.indexOf(event.target as HTMLElement);
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? entries.length - 1
        : event.key === 'ArrowDown' ? (index + 1) % entries.length
          : index <= 0 ? entries.length - 1 : index - 1;
    entries[next]?.focus();
  }

  // Clicks outside are handled by the pointer listener; this covers tabbing away.
  function onBlur(event: FocusEvent<HTMLElement>) {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpenState(false);
  }

  return { open, setOpen, close, button, container, rootProps: { ref: root, onKeyDown, onBlur } };
}
