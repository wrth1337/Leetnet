'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { IconButton } from '@/ui/components/button';
import { useTexts } from '@/ui/i18n/language-provider';
import { CloseIcon, ErrorIcon, InfoIcon, SuccessIcon } from '@/ui/icons';

const icons = { success: SuccessIcon, error: ErrorIcon, info: InfoIcon } as const;
export type ToastKind = keyof typeof icons;
type ToastMessage = { id: number; kind: ToastKind; text: string };

// One message in the corner of the window. Errors stay until closed.
export function Toast({ kind, text, action, onClose }: {
  kind: ToastKind;
  text: string;
  // A link or button that resolves what the message says.
  action?: ReactNode;
  onClose?: () => void;
}) {
  const Icon = icons[kind];
  const texts = useTexts().common;
  return (
    <div className={`toast toast-${kind}`} role={kind === 'error' ? 'alert' : undefined}>
      <Icon />
      <p>{text}</p>
      {action}
      {onClose && <IconButton variant="ghost" size="sm" label={texts.closeMessage} onClick={onClose}><CloseIcon /></IconButton>}
    </div>
  );
}

const ShowToast = createContext<(kind: ToastKind, text: string) => void>(() => {});

// Shows a message of a view in the one toast region. Success and hints go away by themselves.
export const useShowToast = () => useContext(ShowToast);

// The one region in the bottom right corner, after the content so that Tab reaches it there. The root layout
// renders it once; `notices` are the toasts that do not come from a view.
export function ToastProvider({ children, notices, duration = 5000 }: {
  children: ReactNode;
  notices?: ReactNode;
  duration?: number;
}) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const texts = useTexts().common;
  const nextId = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((toast) => toast.id !== id)), []);
  const show = useCallback((kind: ToastKind, text: string) => {
    const id = (nextId.current += 1);
    setToasts((list) => [...list, { id, kind, text }]);
    if (kind === 'error') return;
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      dismiss(id);
    }, duration);
    timers.current.add(timer);
  }, [dismiss, duration]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  return (
    <ShowToast value={show}>
      {children}
      {/* The live region exists before the first message, so screen readers announce it. */}
      <section className="toast-region" aria-label={texts.messages} aria-live="polite">
        {toasts.map((toast) => <Toast key={toast.id} kind={toast.kind} text={toast.text} onClose={() => dismiss(toast.id)} />)}
        {notices}
      </section>
    </ShowToast>
  );
}
