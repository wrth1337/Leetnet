'use client';

import { useState } from 'react';
import { Button } from '@/ui/components/button';
import { copyText } from '@/ui/components/clipboard';
import { Notice, type NoticeKind } from '@/ui/components/notice';

// Copies `text` to the clipboard. `label` names the button for assistive technology
// when several copy buttons share a page.
export function CopyButton({ text, label = 'Kopieren' }: { text: string; label?: string }) {
  const [message, setMessage] = useState<{ kind: NoticeKind; text: string } | null>(null);
  async function copy() {
    setMessage(await copyText(text)
      ? { kind: 'success', text: 'Kopiert.' }
      : { kind: 'info', text: 'Bitte markieren und mit Strg+C kopieren.' });
  }
  return (
    <>
      <Button type="button" onClick={() => void copy()} aria-label={label}>Kopieren</Button>
      {message && <Notice kind={message.kind} className="notice-inline">{message.text}</Notice>}
    </>
  );
}
