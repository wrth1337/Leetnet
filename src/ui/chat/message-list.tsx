'use client';

import { groupMessages, type ChatMessage } from '@/domain/chat-messages';
import { linkedFiles } from '@/domain/file-links';
import { splitLinks } from '@/domain/links';
import { formatClock, formatDayHeading, formatExactTime } from '@/domain/time-format';
import { Button, IconButton } from '@/ui/components/button';
import { TrashIcon } from '@/ui/icons';
import type { PendingMessage } from './use-chat-messages';
import { useNow } from '@/ui/components/use-now';
import { Avatar } from '@/ui/components/avatar';
import { PersonLink } from '@/ui/components/person-link';
import { FileCardView } from './file-card';
import { rejectionReasons } from './send-message';
import { useFileCards, type FileCards } from './use-file-cards';

// `files`: the cards of the files the text links to; a text that is only such a link is replaced by its card.
function Body({ text, files }: { text: string; files: FileCards }) {
  const { ids, linkOnly } = linkedFiles(text, window.location.host);
  return (
    <>
      {!linkOnly && (
        <p className="chat-message-body">
          {splitLinks(text).map((segment, index) => segment.href
            ? <a key={index} href={segment.href} target="_blank" rel="noopener noreferrer">{segment.text}</a>
            : segment.text)}
        </p>
      )}
      {ids.map((id) => <FileCardView key={id} id={id} card={files.cards[id]} failed={files.failed} />)}
    </>
  );
}

function Time({ value }: { value: string }) {
  const time = new Date(value);
  return <time className="chat-message-time" dateTime={value} title={formatExactTime(time)}>{formatClock(time)}</time>;
}

// Messages of one chat: own ones on the right, others on the left. Rooms name the sender above each group.
export function MessageList({ messages, pending, ownId, showSenders, firstNewId, onResend, onRemove }: {
  messages: ChatMessage[];
  pending: PendingMessage[];
  ownId: string;
  showSenders: boolean;
  // The message before which "Neue Nachrichten" stands.
  firstNewId: string | null;
  onResend: (entry: PendingMessage) => void;
  // Set for accounts that may moderate this chat.
  onRemove?: (message: ChatMessage) => void;
}) {
  // Renders again every minute, so "Heute" and "Gestern" stay right in an open chat.
  useNow();
  const now = new Date();
  const files = useFileCards([...messages.map((message) => message.body), ...pending.map((entry) => entry.body)]);
  return (
    <ol className="chat-messages">
      {groupMessages(messages).map(({ message, day, startsGroup: grouped }) => {
        const own = message.sender.id === ownId;
        const firstNew = message.id === firstNewId;
        // The divider interrupts a group, so the sender is named again below it.
        const startsGroup = grouped || firstNew;
        return (
          <li key={message.id} data-message-id={message.id}
            className={`chat-message${own ? ' chat-message-own' : ''}${startsGroup ? ' chat-message-first' : ''}`}>
            {day && <h3 className="chat-day">{formatDayHeading(new Date(message.createdAt), now)}</h3>}
            {firstNew && <p className="chat-unread-divider">Neue Nachrichten</p>}
            {showSenders && startsGroup && !own && (
              <p className="chat-sender">
                <PersonLink id={message.sender.id}>
                  <Avatar id={message.sender.id} size="sm">{message.sender.initials}</Avatar>
                  <span>{message.sender.nickname}</span>
                </PersonLink>
              </p>
            )}
            <div className="chat-message-row">
              <div className="chat-bubble">
                {message.body === null ? <p className="chat-message-removed">Nachricht entfernt</p> : <Body text={message.body} files={files} />}
                <Time value={message.createdAt} />
              </div>
              {onRemove && message.body !== null && (
                <span className="chat-moderation">
                  <IconButton
                    variant="danger" size="sm" onClick={() => onRemove(message)}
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
            <Body text={entry.body} files={files} />
            <Time value={entry.createdAt} />
          </div>
          {entry.status === 'sending'
            ? <p className="chat-delivery">Wird gesendet …</p>
            : (
              <p className="chat-delivery chat-delivery-failed">
                <span role="alert">
                  Nicht gesendet{entry.rejection && rejectionReasons[entry.rejection] ? `: ${rejectionReasons[entry.rejection]}` : ''}
                </span>
                <Button size="sm" onClick={() => onResend(entry)}>Erneut senden</Button>
              </p>
            )}
        </li>
      ))}
    </ol>
  );
}
