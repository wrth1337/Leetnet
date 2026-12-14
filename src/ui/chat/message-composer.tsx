'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { maximumMessageLength, messageCounterFrom } from '@/domain/chat-messages';
import { characterCount, cleanText } from '@/domain/text';
import { IconButton } from '@/ui/components/button';
import { SendIcon } from '@/ui/icons';
import { useTexts } from '@/ui/i18n/language-provider';
import { useRealtime } from '@/ui/realtime/connection';

// Enter sends, Shift+Enter breaks the line. The text stays while the connection is down.
// `recipient` is "#Room" or "@Nickname".
export function MessageComposer({ recipient, onSend }: { recipient: string; onSend: (body: string) => void }) {
  const { status } = useRealtime();
  const texts = useTexts().chat.composer;
  const [text, setText] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const length = characterCount(cleanText(text));
  const sendable = status === 'connected' && length > 0 && length <= maximumMessageLength;

  useEffect(() => field.current?.focus(), []);

  // The field grows with its content up to the height the stylesheet allows.
  useLayoutEffect(() => {
    const element = field.current!;
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight + element.offsetHeight - element.clientHeight}px`;
  }, [text]);

  const submit = () => {
    if (!sendable) return;
    onSend(text);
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
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            // While an input method composes a character, Enter belongs to it.
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            submit();
          }}
        />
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
