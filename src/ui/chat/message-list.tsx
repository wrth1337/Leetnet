'use client';

import { groupMessages, maximumMessageLength, type ChatMessage } from '@/domain/chat-messages';
import { splitLinks } from '@/domain/links';
import { formatClock, formatDayHeading, formatExactTime } from '@/domain/time-format';
import { Button, IconButton } from '@/ui/components/form';
import { TrashIcon } from '@/ui/icons';
import type { PendingMessage } from './use-chat-messages';
import { useNow } from './use-now';

// Follows "Nicht gesendet". Other failures have no reason the sender could act on.
const rejectionReasons: Record<string, string> = {
  forbidden: 'Du hast hier kein Schreibrecht.',
  'not-found': 'Du hast keinen Zugriff auf diesen Chat.',
  'too-long': `Der Text ist länger als ${maximumMessageLength} Zeichen.`,
  'rate-limited': 'Sendelimit erreicht. Warte ein paar Sekunden.',
};

function Body({ text }: { text: string }) {
  return (
    <p className="chat-message-body">
      {splitLinks(text).map((segment, index) => segment.href
        ? <a key={index} href={segment.href} target="_blank" rel="noopener noreferrer">{segment.text}</a>
        : segment.text)}
    </p>
  );
}

function Time({ value }: { value: string }) {
  const time = new Date(value);
  return <time className="chat-message-time" dateTime={value} title={formatExactTime(time)}>{formatClock(time)}</time>;
}

// Messages of one chat: own ones on the right, others on the left. Rooms name the sender above each group.
export function MessageList({ messages, pending, ownId, showSenders, onResend, onRemove }: {
  messages: ChatMessage[];
  pending: PendingMessage[];
  ownId: string;
  showSenders: boolean;
  onResend: (entry: PendingMessage) => void;
  // Set for accounts that may moderate this chat.
  onRemove?: (message: ChatMessage) => void;
}) {
  // Renders again every minute, so "Heute" and "Gestern" stay right in an open chat.
  useNow();
  const now = new Date();
  return (
    <ol className="chat-messages">
      {groupMessages(messages).map(({ message, day, startsGroup }) => {
        const own = message.sender.id === ownId;
        return (
          <li key={message.id} data-message-id={message.id}
            className={`chat-message${own ? ' chat-message-own' : ''}${startsGroup ? ' chat-message-first' : ''}`}>
            {day && <h3 className="chat-day">{formatDayHeading(new Date(message.createdAt), now)}</h3>}
            {showSenders && startsGroup && !own && (
              <p className="chat-sender">
                <span className="avatar avatar-small" aria-hidden="true">{message.sender.initials}</span>
                <span>{message.sender.nickname}</span>
              </p>
            )}
            <div className="chat-message-row">
              <div className="chat-bubble">
                {message.body === null ? <p className="chat-message-removed">Nachricht entfernt</p> : <Body text={message.body} />}
                <Time value={message.createdAt} />
              </div>
              {onRemove && message.body !== null && (
                <span className="chat-moderation">
                  <IconButton
                    danger onClick={() => onRemove(message)}
                    label={`Nachricht von ${message.sender.nickname}, ${formatClock(new Date(message.createdAt))} Uhr, löschen`}
                  >
                    <TrashIcon />
                  </IconButton>
                </span>
              )}
            </div>
          </li>
        );
      })}
      {pending.map((entry) => (
        <li key={entry.clientMessageId} className={`chat-message chat-message-own chat-message-first chat-message-${entry.status}`}>
          <div className="chat-bubble">
            <Body text={entry.body} />
            <Time value={entry.createdAt} />
          </div>
          {entry.status === 'sending'
            ? <p className="chat-delivery">Wird gesendet …</p>
            : (
              <p className="chat-delivery chat-delivery-failed">
                <span role="alert">
                  Nicht gesendet{entry.rejection && rejectionReasons[entry.rejection] ? `: ${rejectionReasons[entry.rejection]}` : ''}
                </span>
                <Button onClick={() => onResend(entry)}>Erneut senden</Button>
              </p>
            )}
        </li>
      ))}
    </ol>
  );
}
