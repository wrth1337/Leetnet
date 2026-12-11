'use client';

import { useState } from 'react';
import { Button } from '@/ui/components/button';
import { copyText } from '@/ui/components/clipboard';
import { Notice, type NoticeKind } from '@/ui/components/notice';
import { useTexts } from '@/ui/i18n/language-provider';

// Copies `text` to the clipboard. `label` names the button for assistive technology
// when several copy buttons share a page.
export function CopyButton({ text, label }: { text: string; label?: string }) {
  const texts = useTexts().common;
  const [message, setMessage] = useState<{ kind: NoticeKind; text: string } | null>(null);
  async function copy() {
    setMessage(await copyText(text)
      ? { kind: 'success', text: texts.copied }
      : { kind: 'info', text: texts.copyByHand });
  }
  return (
    <>
      <Button type="button" onClick={() => void copy()} aria-label={label ?? texts.copy}>{texts.copy}</Button>
      {message && <Notice kind={message.kind} className="notice-inline">{message.text}</Notice>}
    </>
  );
}
