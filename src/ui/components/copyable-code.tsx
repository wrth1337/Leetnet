'use client';

import { useEffect, useState } from 'react';
import { Button, IconButton } from '@/ui/components/button';
import { copyText } from '@/ui/components/clipboard';
import { useShowToast } from '@/ui/components/toast';
import { useTexts } from '@/ui/i18n/language-provider';
import { CheckIcon, CopyIcon } from '@/ui/icons';

const confirmationTime = 2000;

// Copies and reports for a short moment that it did. If the browser allows neither way, a message says how to copy.
function useCopy(text: string) {
  const texts = useTexts().common;
  const showToast = useShowToast();
  // Counts the copies, so copying again restarts the confirmation.
  const [copies, setCopies] = useState(0);
  useEffect(() => {
    if (!copies) return;
    const timer = setTimeout(() => setCopies(0), confirmationTime);
    return () => clearTimeout(timer);
  }, [copies]);
  async function copy() {
    if (await copyText(text)) setCopies((count) => count + 1);
    else showToast('info', texts.copyByHand);
  }
  return { copied: copies > 0, copy: () => void copy() };
}

// Inline code with a small copy button: server addresses, IPs, commands.
export function InlineCode({ text }: { text: string }) {
  const texts = useTexts().common;
  const { copied, copy } = useCopy(text);
  return (
    <span className="code-inline" data-copied={copied || undefined}>
      <code>{text}</code>
      <IconButton variant="ghost" size="sm" label={texts.copyInline(text)} onClick={copy}>
        {copied ? <CheckIcon /> : <CopyIcon />}
      </IconButton>
      <span className="code-copied" role="status">{copied && texts.copiedShort}</span>
    </span>
  );
}

export function CodeBlock({ text }: { text: string }) {
  const texts = useTexts().common;
  const { copied, copy } = useCopy(text);
  return (
    <div className="code-block" data-copied={copied || undefined}>
      <pre><code>{text}</code></pre>
      <Button type="button" variant="ghost" size="sm" aria-label={texts.copyBlock} onClick={copy}>
        {copied ? <CheckIcon /> : <CopyIcon />}
        <span role="status">{copied && texts.copiedShort}</span>
      </Button>
    </div>
  );
}
