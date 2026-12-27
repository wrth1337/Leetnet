'use client';

import { createContext, useContext, useEffect, useId, useRef, type MutableRefObject, type ReactNode } from 'react';

const BusyContext = createContext<MutableRefObject<boolean> | null>(null);

// While a request is running the dialog ignores Escape, so its result cannot get lost.
export function useDialogBusy(busy: boolean) {
  const flag = useContext(BusyContext);
  useEffect(() => {
    if (flag) flag.current = busy;
    return () => { if (flag) flag.current = false; };
  }, [flag, busy]);
}

// Modal dialog on the native <dialog>: the heading names it, Escape closes it and the focus
// returns to the control that opened it. Children are only mounted while open, so their state
// (for example a shown password) is gone after closing.
export function Dialog({ open, title, size = 'md', onClose, children }: {
  open: boolean;
  title: string;
  // 'sm' for confirmations, 'md' for forms, 'wide' for a table, 'image' for the large view of a picture.
  size?: 'sm' | 'md' | 'wide' | 'image';
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const busy = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      // After a deletion the opener may be gone; the page's main region is the fallback.
      (opener?.isConnected ? opener : document.getElementById('start'))?.focus();
    };
  }, [open]);

  return (
    <dialog ref={ref} className={size === 'md' ? 'dialog' : `dialog dialog-${size}`} aria-labelledby={titleId}
      // The close event of a dialog the page already closed can arrive late; it must not close the next one,
      // which may already be open again.
      onClose={(event) => { if (open && !event.currentTarget.open) onClose(); }}
      // Escape closes through the state at once: the close event comes later, and until then the page would take
      // the dialog for open and could not open it again. A file field inside reports its own cancel here too.
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        if (!busy.current) onClose();
      }}>
      {open && (
        <BusyContext.Provider value={busy}>
          <h2 id={titleId} className="dialog-title">{title}</h2>
          {children}
        </BusyContext.Provider>
      )}
    </dialog>
  );
}
