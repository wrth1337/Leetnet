'use client';

import { useState } from 'react';
import type { ChatMessage } from '@/domain/chat-messages';
import { Dialog, useDialogBusy } from '@/ui/components/dialog';
import { Button } from '@/ui/components/button';
import { Notice } from '@/ui/components/notice';

type Props = { onRemove: (messageId: string) => Promise<boolean>; onClose: () => void };

// Confirms the removal of one room message; it cannot be undone.
export function RemoveMessageDialog({ message, onRemove, onClose }: Props & { message: ChatMessage | null }) {
  return (
    <Dialog open={message !== null} title="Nachricht löschen" size="sm" onClose={onClose}>
      {message && <Body message={message} onRemove={onRemove} onClose={onClose} />}
    </Dialog>
  );
}

function Body({ message, onRemove, onClose }: Props & { message: ChatMessage }) {
  const [state, setState] = useState<'form' | 'saving' | 'error'>('form');
  useDialogBusy(state === 'saving');
  const confirm = async () => {
    setState('saving');
    if (await onRemove(message.id)) onClose();
    else setState('error');
  };
  return (
    <>
      <p>Nachricht von <strong>{message.sender.nickname}</strong> für alle löschen? Das lässt sich nicht rückgängig machen.</p>
      {state === 'error' && <Notice kind="error">Die Nachricht konnte nicht gelöscht werden.</Notice>}
      <div className="dialog-actions">
        <Button type="button" disabled={state === 'saving'} onClick={onClose}>Abbrechen</Button>
        <Button variant="danger" type="button" disabled={state === 'saving'} onClick={() => void confirm()}>Löschen</Button>
      </div>
    </>
  );
}
