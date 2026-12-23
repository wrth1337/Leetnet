'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ChatPerson } from '@/domain/chat-targets';
import { guessMentionIds, insertMention, mentionQueryAt } from '@/domain/mentions';
import { matchesName } from '@/domain/participant-search';
import { maximumMessageLength, messageCounterFrom } from '@/domain/chat-messages';
import { characterCount, cleanText } from '@/domain/text';
import { IconButton } from '@/ui/components/button';
import { SuggestionList } from '@/ui/components/suggestion-list';
import { SendIcon } from '@/ui/icons';
import { useTexts } from '@/ui/i18n/language-provider';
import { useRealtime } from '@/ui/realtime/connection';

// Enter sends, Shift+Enter breaks the line. The text stays while the connection is down.
// `recipient` is "#Room" or "@Nickname". `roomId` is set in rooms only: there `@` offers the people who may read the
// room, and `onSend` gets the ids of those the text names.
export function MessageComposer({ recipient, roomId, onSend }: {
  recipient: string; roomId?: string; onSend: (body: string, mentions: string[]) => void;
}) {
  const { status } = useRealtime();
  const texts = useTexts().chat.composer;
  const [text, setText] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState(0);
  const [people, setPeople] = useState<ChatPerson[] | null>(null);
  const [active, setActive] = useState(0);
  // The place of the "@" whose list was closed with Esc; typing on after it keeps it closed.
  const [dismissed, setDismissed] = useState<number | null>(null);
  const length = characterCount(cleanText(text));
  const sendable = status === 'connected' && length > 0 && length <= maximumMessageLength;

  useEffect(() => field.current?.focus(), []);

  const typing = roomId ? mentionQueryAt(text, caret) : null;
  const wanted = typing !== null;
  // Leaving the name ends the dismissal: the next "@" opens the list again.
  useEffect(() => { if (!wanted) setDismissed(null); }, [wanted]);
  // The people load with the first "@"; a failed load is tried again with the next one.
  useEffect(() => {
    if (!roomId || !wanted || people !== null) return;
    let cancelled = false;
    fetch(`/chat/rooms/${roomId}/mentionable`, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Mentionable request failed with ${response.status}.`);
        const data = await response.json() as { people: ChatPerson[] };
        if (!cancelled) setPeople(data.people);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [roomId, wanted, people]);

  const matches = typing && people && dismissed !== typing.start ? people.filter((person) => matchesName(person, typing.query)) : [];
  const open = matches.length > 0;
  const selected = matches[Math.min(active, matches.length - 1)];

  const pick = (person: ChatPerson) => {
    if (!typing) return;
    const next = insertMention(text, typing.start, caret, person.nickname);
    setText(next.text);
    setCaret(next.caret);
    // The caret moves once the field holds the new text.
    requestAnimationFrame(() => field.current?.setSelectionRange(next.caret, next.caret));
  };

  // The field grows with its content up to the height the stylesheet allows.
  useLayoutEffect(() => {
    const element = field.current!;
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight + element.offsetHeight - element.clientHeight}px`;
  }, [text]);

  const submit = () => {
    if (!sendable) return;
    onSend(text, roomId && people ? guessMentionIds(text, people) : []);
    setText('');
    field.current?.focus();
  };

  return (
    <form className="chat-composer" onSubmit={(event) => { event.preventDefault(); submit(); }}>
      {status === 'disconnected' && (
        <p className="chat-composer-hint" role="status">{texts.offline}</p>
      )}
      {status === 'limited' && (
        <p className="chat-composer-hint" role="status">{texts.limited}</p>
      )}
      {status === 'signed-out' && (
        <p className="chat-composer-hint" role="status">{texts.signedOut}</p>
      )}
      <div className="chat-composer-row">
        <label className="visually-hidden" htmlFor="chat-message">{texts.label(recipient)}</label>
        <textarea
          ref={field} id="chat-message" className="form-input chat-composer-field" rows={1}
          placeholder={texts.label(recipient)} value={text}
          aria-autocomplete={roomId ? 'list' : undefined} aria-controls={open ? 'chat-mention-list' : undefined}
          aria-activedescendant={open && selected ? `chat-mention-list-${selected.id}` : undefined}
          onChange={(event) => { setText(event.target.value); setCaret(event.target.selectionStart); setActive(0); }}
          onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (open && typing) {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const step = event.key === 'ArrowDown' ? 1 : -1;
                setActive((index) => (Math.min(index, matches.length - 1) + step + matches.length) % matches.length);
                return;
              }
              if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
                event.preventDefault();
                pick(selected!);
                return;
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                setDismissed(typing.start);
                return;
              }
            }
            if (event.key !== 'Enter' || event.shiftKey) return;
            event.preventDefault();
            submit();
          }}
        />
        {open && <SuggestionList id="chat-mention-list" label={texts.suggestions} people={matches} active={Math.min(active, matches.length - 1)} onPick={pick} />}
        <span className="chat-send">
          <IconButton variant="ghost" type="submit" label={texts.send} disabled={!sendable}><SendIcon /></IconButton>
        </span>
      </div>
      <p className="chat-composer-keys">{texts.hint}</p>
      {length >= messageCounterFrom && (
        <p className={`chat-counter${length > maximumMessageLength ? ' chat-counter-over' : ''}`}>
          {length} / {maximumMessageLength}
        </p>
      )}
    </form>
  );
}
