'use client';

// "Im Chat teilen": choose one of the chats the account may write to and send the file's address there. The
// readers' cards follow their own rights, so sharing grants nobody anything.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { entryName, entryTarget, type ChatListEntry } from '@/domain/chat-list';
import { chatAddress } from '@/domain/chat-targets';
import type { CatalogFile } from '@/domain/file-catalog';
import { createClientMessageId, emitMessage, rejectionReasons } from '@/ui/chat/send-message';
import { Button } from '@/ui/components/button';
import { Dialog, useDialogBusy } from '@/ui/components/dialog';
import { Actions } from '@/ui/components/dialog-action';
import { Notice } from '@/ui/components/notice';
import { Select } from '@/ui/components/select';
import { useRealtime } from '@/ui/realtime/connection';
import { AppLink } from '@/ui/components/app-link';

export function ShareFileDialog({ file, onClose }: { file: CatalogFile | null; onClose: () => void }) {
  return (
    <Dialog open={file !== null} title="Im Chat teilen" onClose={onClose}>
      {file && <ShareBody file={file} onClose={onClose} />}
    </Dialog>
  );
}

const writable = (entry: ChatListEntry) => entry.kind === 'direct' || entry.access !== 'read';
// Rooms carry the sign of their list icon, so a room and a person of the same name can be told apart.
const label = (entry: ChatListEntry) => entry.kind === 'room' ? `# ${entry.name}` : entry.partner.nickname;
const valueOf = (entry: ChatListEntry) => chatAddress(entryTarget(entry));

type State = { kind: 'form'; error?: string } | { kind: 'sending' } | { kind: 'done'; chat: ChatListEntry };

function ShareBody({ file, onClose }: { file: CatalogFile; onClose: () => void }) {
  const { socket, status } = useRealtime();
  // undefined: still loading; null: loading failed.
  const [chats, setChats] = useState<ChatListEntry[] | null | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const [chosen, setChosen] = useState('');
  const [state, setState] = useState<State>({ kind: 'form' });
  // Kept per chat, so trying again after a missing answer cannot post the file twice.
  const sendIds = useRef(new Map<string, string>());
  useDialogBusy(state.kind === 'sending');

  useEffect(() => {
    let cancelled = false;
    fetch('/chat/list', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Chat list request failed with ${response.status}.`);
        const { chats: loaded } = await response.json() as { chats: ChatListEntry[] };
        if (!cancelled) setChats(loaded.filter(writable));
      })
      .catch((error: unknown) => {
        console.error('Could not load the chat list:', error);
        if (!cancelled) setChats(null);
      });
    return () => { cancelled = true; };
  }, [attempt]);

  const target = chats?.find((entry) => valueOf(entry) === chosen);
  const connected = status === 'connected' && socket !== null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!target || !socket || !connected) return;
    setState({ kind: 'sending' });
    const sendId = sendIds.current.get(chosen) ?? createClientMessageId();
    sendIds.current.set(chosen, sendId);
    try {
      const reply = await emitMessage(socket, entryTarget(target), sendId, `${window.location.origin}/files/${file.id}`);
      if (reply.ok) return setState({ kind: 'done', chat: target });
      setState({ kind: 'form', error: rejectionReasons[reply.error] ?? 'Die Datei konnte nicht geteilt werden.' });
    } catch {
      setState({ kind: 'form', error: 'Der Server hat nicht geantwortet. Versuche es erneut.' });
    }
  }

  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">„{file.name}“ wurde in „{entryName(state.chat)}“ geteilt.</Notice>
        <Actions>
          <Button type="button" autoFocus onClick={onClose}>Schließen</Button>
          <AppLink className="button button-primary" href={valueOf(state.chat)}>Zum Chat</AppLink>
        </Actions>
      </>
    );
  }
  return (
    <form onSubmit={(event) => void submit(event)}>
      <p>Der Link zu „{file.name}“ wird als Nachricht gesendet. Herunterladen kann nur, wer die Datei auch hier sehen darf.</p>
      {chats === undefined && <p role="status">Chats werden geladen …</p>}
      {chats === null && (
        <>
          <Notice kind="error">Die Chats konnten nicht geladen werden.</Notice>
          <Button type="button" onClick={() => { setChats(undefined); setAttempt((value) => value + 1); }}>Erneut versuchen</Button>
        </>
      )}
      {chats && chats.length === 0 && <p role="status">Du kannst gerade in keinen Chat schreiben.</p>}
      {chats && chats.length > 0 && (
        <Select id="share-chat" label="Chat" value={chosen} onChange={setChosen} disabled={state.kind === 'sending'}
          options={chats.map((entry) => ({ value: valueOf(entry), label: label(entry) }))} />
      )}
      {chats && chats.length > 0 && !target && <p className="form-help">Wähle einen Chat, um zu teilen.</p>}
      {!connected && <p role="status">Verbindung wird aufgebaut …</p>}
      {state.kind === 'form' && state.error && <Notice kind="error">{state.error}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'sending'} onClick={onClose}>Abbrechen</Button>
        <Button variant="primary" type="submit" disabled={!target || !connected || state.kind === 'sending'}>
          {state.kind === 'sending' ? 'Wird gesendet…' : 'Teilen'}
        </Button>
      </Actions>
    </form>
  );
}
