'use client';

import { groupMessages, type ChatMessage } from '@/domain/chat-messages';
import { linkedFiles } from '@/domain/file-links';
import { Fragment } from 'react';
import { splitLinks } from '@/domain/links';
import { splitMentions, type Mention as MentionData } from '@/domain/mentions';
import { formatClock, formatDayHeading, formatExactTime, formatMessageTime } from '@/domain/time-format';
import { Button, IconButton } from '@/ui/components/button';
import { TrashIcon } from '@/ui/icons';
import type { PendingMessage } from './use-chat-messages';
import { useNow } from '@/ui/components/use-now';
import { useFeatures, usePart } from '@/ui/features';
import { AdminBadge } from '@/ui/components/admin-badge';
import { Avatar } from '@/ui/components/avatar';
import { Mention } from '@/ui/components/mention';
import { ReactionBar, ReactionChips } from '@/ui/components/reactions';
import type { ReactionEmoji } from '@/domain/reactions';
import { PersonLink } from '@/ui/components/person-link';
import { FileCardView } from './file-card';
import { rejectionReason } from './send-message';
import { useFileCards, type FileCards } from './use-file-cards';
import { useLongPress } from './use-long-press';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

// `files`: the cards of the files the text links to; a text that is only such a link is replaced by its card.
// null: there are no cards, because the file area is switched off, and the text stays as written.
function Body({ text, files, mentions, ownId }: { text: string; files: FileCards | null; mentions: MentionData[]; ownId: string }) {
  const { ids, linkOnly } = files ? linkedFiles(text, window.location.host) : { ids: [], linkOnly: false };
  return (
    <>
      {!linkOnly && (
        <p className="chat-message-body">
          {splitLinks(text).map((segment, index) => segment.href
            ? <a key={index} href={segment.href} target="_blank" rel="noopener noreferrer">{segment.text}</a>
            : <Fragment key={index}>{splitMentions(segment.text, mentions).map(({ text: part, mention }, position) => mention
              ? <Mention key={position} id={mention.id} nickname={mention.nickname} own={mention.id === ownId} />
              : part)}</Fragment>)}
        </p>
      )}
      {files && ids.map((id) => <FileCardView key={id} id={id} card={files.cards[id]} failed={files.failed} />)}
    </>
  );
}

function Time({ value, className, format }: { value: string; className: string; format: 'clock' | 'full' }) {
  const language = useLanguage();
  const time = new Date(value);
  return (
    <time className={className} dateTime={value} title={formatExactTime(language, time)}>
      {format === 'clock' ? formatClock(language, time) : formatMessageTime(language, time, new Date())}
    </time>
  );
}

// Messages of one chat as rows: the first of a group names the sender, the following ones only show their text.
export function MessageList({ messages, pending, own, firstNewId, onResend, onRemove, onReact }: {
  messages: ChatMessage[];
  pending: PendingMessage[];
  own: ChatMessage['sender'];
  // The message before which "New messages" stands.
  firstNewId: string | null;
  onResend: (entry: PendingMessage) => void;
  // Set for accounts that may moderate this chat.
  onRemove?: (message: ChatMessage) => void;
  // Set while the area "Reactions" is on.
  onReact?: (messageId: string, emoji: ReactionEmoji) => void;
}) {
  const language = useLanguage();
  const texts = useTexts().chat;
  // Renders again every minute, so "Today" and "Yesterday" stay right in an open chat.
  useNow();
  const now = new Date();
  const showCards = usePart('file-cards');
  const showMentions = useFeatures().has('mentions');
  const cards = useFileCards(showCards ? [...messages.map((message) => message.body), ...pending.map((entry) => entry.body)] : []);
  const files = showCards ? cards : null;
  const press = useLongPress();
  // Unconfirmed messages stand at the end and group like stored ones.
  const waiting = new Map(pending.map((entry) => [entry.clientMessageId, entry]));
  const rows = [...messages, ...pending.map((entry): ChatMessage => ({
    id: entry.clientMessageId, clientMessageId: entry.clientMessageId, sender: own, body: entry.body, createdAt: entry.createdAt, mentions: [], reactions: [],
  }))];
  return (
    <ol className="chat-messages">
      {groupMessages(rows).map(({ message, day, startsGroup: grouped }) => {
        const entry = waiting.get(message.id);
        const firstNew = message.id === firstNewId;
        // The divider interrupts a group, so the sender is named again below it.
        const startsGroup = grouped || firstNew;
        const reason = entry && rejectionReason(texts, entry.rejection);
        const removable = !entry && message.body !== null && onRemove !== undefined;
        const reactable = !entry && message.body !== null && onReact !== undefined;
        const react = (emoji: ReactionEmoji) => { press.close(); onReact!(message.id, emoji); };
        return (
          <li key={message.id} data-message-id={entry ? undefined : message.id}
            className={`chat-message${startsGroup ? ' chat-message-first' : ''}${entry ? ` chat-message-${entry.status}` : ''}`}>
            {day && <h3 className="chat-day">{formatDayHeading(language, new Date(message.createdAt), now)}</h3>}
            {firstNew && <p className="chat-unread-divider">{texts.conversation.newMessages}</p>}
            <div className="chat-message-row" data-actions-open={press.openId === message.id || undefined}
              {...(removable || reactable ? press.handlers(message.id) : {})}>
              <div className="chat-message-gutter">
                {startsGroup
                  ? <Avatar id={message.sender.id}>{message.sender.initials}</Avatar>
                  : <Time value={message.createdAt} className="chat-message-gutter-time" format="clock" />}
              </div>
              <div className="chat-message-content">
                {startsGroup && (
                  <p className="chat-sender" data-admin={message.sender.isAdmin || undefined}>
                    <PersonLink id={message.sender.id}><bdi>{message.sender.nickname}</bdi></PersonLink>
                    {message.sender.isAdmin && <AdminBadge />}
                    <Time value={message.createdAt} className="chat-message-time" format="full" />
                  </p>
                )}
                {message.body === null ? <p className="chat-message-removed">{texts.messages.removed}</p> : <Body text={message.body} files={files} mentions={showMentions ? message.mentions : []} ownId={own.id} />}
                {reactable && <ReactionChips reactions={message.reactions} ownId={own.id} onToggle={react} />}
                {entry?.status === 'sending' && <p className="chat-delivery">{texts.messages.sending}</p>}
                {entry?.status === 'failed' && (
                  <p className="chat-delivery chat-delivery-failed">
                    <span role="alert">{texts.messages.notSent}{reason ? `: ${reason}` : ''}</span>
                    <Button size="sm" onClick={() => onResend(entry)}>{texts.messages.resend}</Button>
                  </p>
                )}
              </div>
              {(removable || reactable) && (
                <div className="chat-actions">
                  {reactable && <ReactionBar reactions={message.reactions} ownId={own.id} onToggle={react} />}
                  {removable && (
                  <IconButton
                    variant="danger" size="sm" onClick={() => { press.close(); onRemove!(message); }}
                    label={texts.messages.remove(message.sender.nickname, formatClock(language, new Date(message.createdAt)))}
                  >
                    <TrashIcon />
                    <span className="chat-action-label">{texts.messages.removeShort}</span>
                  </IconButton>
                  )}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
