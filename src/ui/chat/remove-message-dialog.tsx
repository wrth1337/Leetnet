'use client';

import { useState } from 'react';
import type { ChatMessage } from '@/domain/chat-messages';
import { Dialog, useDialogBusy } from '@/ui/components/dialog';
import { Button } from '@/ui/components/button';
import { Notice } from '@/ui/components/notice';
import { useTexts } from '@/ui/i18n/language-provider';

type Props = { onRemove: (messageId: string) => Promise<boolean>; onClose: () => void };

// Confirms the removal of one room message; it cannot be undone.
export function RemoveMessageDialog({ message, onRemove, onClose }: Props & { message: ChatMessage | null }) {
  const texts = useTexts().chat.removeDialog;
  return (
    <Dialog open={message !== null} title={texts.title} size="sm" onClose={onClose}>
      {message && <Body message={message} onRemove={onRemove} onClose={onClose} />}
    </Dialog>
  );
}

function Body({ message, onRemove, onClose }: Props & { message: ChatMessage }) {
  const texts = useTexts();
  const dialog = texts.chat.removeDialog;
  const [state, setState] = useState<'form' | 'saving' | 'error'>('form');
  useDialogBusy(state === 'saving');
  const confirm = async () => {
    setState('saving');
    if (await onRemove(message.id)) onClose();
    else setState('error');
  };
  return (
    <>
      <p>{dialog.confirmBefore}<strong>{message.sender.nickname}</strong>{dialog.confirmAfter}</p>
      {state === 'error' && <Notice kind="error">{dialog.failed}</Notice>}
      <div className="dialog-actions">
        <Button type="button" disabled={state === 'saving'} onClick={onClose}>{texts.common.cancel}</Button>
        <Button variant="danger" type="button" disabled={state === 'saving'} onClick={() => void confirm()}>{dialog.submit}</Button>
      </div>
    </>
  );
}
