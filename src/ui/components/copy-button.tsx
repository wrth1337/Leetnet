'use client';

import { useRef, useState } from 'react';
import { Button } from '@/ui/components/form';
import { Notice, type NoticeKind } from '@/ui/components/notice';

// Copies `text` to the clipboard. `label` names the button for assistive technology
// when several copy buttons share a page.
export function CopyButton({ text, label = 'Kopieren' }: { text: string; label?: string }) {
  const [message, setMessage] = useState<{ kind: NoticeKind; text: string } | null>(null);
  const fallback = useRef<HTMLInputElement>(null);
  async function copy() {
    const copied = { kind: 'success', text: 'Kopiert.' } as const;
    try {
      // The clipboard API needs a secure context; on a plain-http LAN address the fallback applies.
      if (!navigator.clipboard) throw new Error('unavailable');
      await navigator.clipboard.writeText(text);
      setMessage(copied);
    } catch {
      const field = fallback.current;
      field?.select();
      setMessage(field && document.execCommand('copy') ? copied : { kind: 'info', text: 'Bitte markieren und mit Strg+C kopieren.' });
    }
  }
  return (
    <>
      <input ref={fallback} className="visually-hidden" readOnly value={text} tabIndex={-1} aria-hidden="true" />
      <Button type="button" onClick={() => void copy()} aria-label={label}>Kopieren</Button>
      {message && <Notice kind={message.kind} className="notice-inline">{message.text}</Notice>}
    </>
  );
}
