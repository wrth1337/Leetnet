'use client';

import { useFeatures } from '@/ui/features';
import { lazyDialog } from '@/ui/components/lazy-dialog';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { findEntry } from '@/domain/chat-list';
import { compareMessages, type ChatMessage } from '@/domain/chat-messages';
import type { ChatAccess } from '@/domain/chat-permissions';
import { fullName, type ChatPerson, type ChatTargetRef } from '@/domain/chat-targets';
import { Button } from '@/ui/components/button';
import { Notice } from '@/ui/components/notice';
import { RoomIcon } from '@/ui/icons';
import { ChatBackLink } from './chat-back-link';
import { ChatConnectionStatus } from './chat-connection-status';
import { useChats } from './chat-list-context';
import { rememberLastRoom } from './last-room';
import { ChatUnavailable } from './chat-unavailable';
import { FavoriteButton } from './favorite-button';
import { MessageComposer } from './message-composer';
import { MessageList } from './message-list';
import { useChatMessages, type PendingMessage } from './use-chat-messages';
import { useReadTracking } from './use-read-tracking';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { EmptyState } from '@/ui/components/empty-state';
import { Skeleton } from '@/ui/components/skeleton';
import { AdminBadge } from '@/ui/components/admin-badge';
import { PersonLink } from '@/ui/components/person-link';
import { plural } from '@/domain/i18n/plural';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

const RemoveMessageDialog = lazyDialog(() => import('./remove-message-dialog').then((m) => m.RemoveMessageDialog), (props) => props.message !== null);

// Distance from the end up to which new messages scroll along.
const bottomTolerance = 80;
// Distance from the start from which older messages are loaded.
const loadDistance = 100;

const isAtBottom = (log: HTMLElement) => log.scrollHeight - log.scrollTop - log.clientHeight <= bottomTolerance;

export type OpenChat =
  | { kind: 'room'; id: string; name: string; access: Exclude<ChatAccess, 'none'> }
  | { kind: 'direct'; partner: ChatPerson; access: 'read' | 'write' };

export function Conversation({ chat, own }: { chat: OpenChat; own: ChatMessage['sender'] }) {
  const texts = useTexts().chat;
  const language = useLanguage();
  const ownId = own.id;
  const direct = chat.kind === 'direct' ? chat.partner : null;
  const roomId = chat.kind === 'room' ? chat.id : null;
  useEffect(() => {
    if (roomId) rememberLastRoom(ownId, roomId);
  }, [ownId, roomId]);
  const atBottom = useRef(true);
  const isFollowing = useCallback(() => document.visibilityState === 'visible' && atBottom.current, []);
  const { status, messages, firstNewId, gap, complete, older, loadOlder, retryLoading, pending, send, resend, remove, react, trim } =
    useChatMessages(chat.kind, chat.kind === 'direct' ? chat.partner.id : chat.id, ownId, isFollowing);
  const reactionsOn = useFeatures().has('reactions');
  const [removing, setRemoving] = useState<ChatMessage | null>(null);
  const { chats, setFavorite } = useChats();
  const target: ChatTargetRef = chat.kind === 'direct'
    ? { kind: 'direct', accountId: chat.partner.id } : { kind: 'room', id: chat.id };
  // Only a listed chat can be a favorite; a new conversation is listed with its first message.
  const entry = findEntry(chats, target);
  // The list is reloaded when rights change, so an open room follows them without reloading the page.
  const access = entry?.kind === 'room' ? entry.access : chat.access;
  const readOnly = access === 'read';
  // The server checks the right again; direct conversations are never moderated.
  const canModerate = chat.kind === 'room' && access === 'moderate';
  // The list knows about a rename before the page is loaded again.
  const name = chat.kind === 'direct' ? chat.partner.nickname : entry?.kind === 'room' ? entry.name : chat.name;
  // A room that leaves the list while open was deleted or is no longer readable.
  const [wasListed, setWasListed] = useState(false);
  if (entry && !wasListed) setWasListed(true);
  const [favoriteError, setFavoriteError] = useState(false);
  const toggleFavorite = async () => {
    setFavoriteError(false);
    if (!await setFavorite(target, !entry?.favorite)) setFavoriteError(true);
  };
  const log = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // The list as it was last laid out, to tell older messages from new ones.
  const shown = useRef<{ first?: string; last?: ChatMessage; height: number; pending: number }>({ height: 0, pending: 0 });
  // Messages of others that arrived below the reading position since the reader left the end.
  const [newCount, setNewCount] = useState(0);

  const scrollToBottom = () => {
    const element = log.current;
    if (element) element.scrollTop = element.scrollHeight;
    atBottom.current = true;
    setNewCount(0);
  };

  useEffect(() => {
    if (readOnly) heading.current?.focus();
  }, [readOnly]);

  const first = messages[0]?.id;
  useLayoutEffect(() => {
    const element = log.current;
    if (!element || status !== 'ready') return;
    const before = shown.current;
    const ownSent = pending.length > before.pending;
    // A conversation with new messages opens where they start.
    const divider = before.height === 0 ? element.querySelector('.chat-unread-divider') : null;
    if (divider) {
      element.scrollTop += divider.getBoundingClientRect().top - element.getBoundingClientRect().top;
      atBottom.current = isAtBottom(element);
    } else if (before.height === 0 || ownSent || atBottom.current) {
      element.scrollTop = element.scrollHeight;
      atBottom.current = true;
    } else {
      // Older messages above: keep the reading position.
      if (before.first !== first) element.scrollTop += element.scrollHeight - before.height;
      const previous = before.last;
      const arrived = previous
        ? messages.filter((message) => message.sender.id !== ownId && compareMessages(message, previous) > 0).length : 0;
      if (arrived > 0) setNewCount((count) => count + arrived);
    }
    shown.current = { first, last: messages.at(-1), height: element.scrollHeight, pending: pending.length };
  }, [status, messages, pending.length, first, ownId]);

  useReadTracking(log, messages, ownId, gap, target);

  // A first page that does not fill the window cannot be scrolled up, so the older one is loaded right away.
  useEffect(() => {
    const element = log.current;
    if (!element || status !== 'ready' || complete || older !== 'idle' || element.clientHeight === 0) return;
    if (element.scrollHeight <= element.clientHeight) loadOlder();
  }, [status, complete, older, loadOlder]);

  const onScroll = () => {
    const element = log.current!;
    atBottom.current = isAtBottom(element);
    if (atBottom.current) {
      setNewCount(0);
      trim();
    }
    shown.current.height = element.scrollHeight;
    if (element.scrollTop <= loadDistance && status === 'ready' && !complete && older === 'idle') loadOlder();
  };

  const onResend = (entry: PendingMessage) => {
    resend(entry);
    scrollToBottom();
  };

  if (chat.kind === 'room' && wasListed && !entry) {
    return <ChatUnavailable message={texts.unavailable.lostAccess} />;
  }

  return (
    <section className="chat-conversation" aria-label={texts.conversation.label}>
      <div className="chat-conversation-head" data-kind={chat.kind}>
        <ChatBackLink />
        <Avatar id={direct?.id} presence>{direct ? direct.initials : <RoomIcon />}</Avatar>
        <div className="chat-conversation-title">
          <div className="chat-conversation-name">
            <h2 ref={heading} tabIndex={-1}>{direct ? <PersonLink id={direct.id}><bdi>{name}</bdi></PersonLink> : name}</h2>
            {direct?.isAdmin && <AdminBadge />}
          </div>
          <div className="chat-conversation-meta">
            <ChatConnectionStatus />
            {direct && <span className="chat-partner-name">{fullName(direct)}</span>}
          </div>
        </div>
        {entry && <FavoriteButton target={target} favorite={entry.favorite} onToggle={() => void toggleFavorite()} />}
        {readOnly && <Badge>{texts.conversation.readOnly}</Badge>}
      </div>
      {favoriteError && <div className="chat-notice"><Notice kind="error">{texts.favorite.failed}</Notice></div>}
      <div className="chat-history">
        <div ref={log} className="chat-log" role="log" aria-label={texts.conversation.log(name)} tabIndex={0} onScroll={onScroll}>
          {status === 'loading' && <Skeleton rows={6} className="chat-skeleton" label={texts.conversation.loading} />}
          {status === 'error' && (
            <EmptyState kind="error" className="chat-empty" action={<Button onClick={retryLoading}>{texts.conversation.retry}</Button>}>
              {texts.conversation.loadFailed}
            </EmptyState>
          )}
          {status === 'ready' && messages.length === 0 && pending.length === 0 && (
            <EmptyState role="status" className="chat-empty" title={texts.conversation.emptyTitle}>
              {readOnly ? texts.conversation.emptyReadOnly
                : direct ? texts.conversation.emptyDirect(name) : texts.conversation.emptyRoom}
            </EmptyState>
          )}
          {status === 'ready' && (messages.length > 0 || pending.length > 0) && (
            <>
              {/* Keeps its height, so loading does not move the messages. */}
              <div className="chat-history-start">
                {complete && <p>{texts.conversation.historyStart}</p>}
                {!complete && older === 'loading' && <p role="status">{texts.conversation.olderLoading}</p>}
                {!complete && older === 'error' && (
                  <p role="alert">{texts.conversation.olderFailed} <Button onClick={loadOlder}>{texts.conversation.retry}</Button></p>
                )}
              </div>
              <MessageList messages={messages} pending={pending} own={own} onResend={onResend}
                firstNewId={firstNewId} onRemove={canModerate ? setRemoving : undefined}
                onReact={reactionsOn ? (messageId, emoji) => void react(messageId, emoji) : undefined} />
            </>
          )}
        </div>
        {newCount > 0 && (
          <Button type="button" className="chat-new-messages" onClick={scrollToBottom}>
            {plural(language, newCount, texts.conversation.jump)(newCount)}
          </Button>
        )}
      </div>
      {readOnly
        ? (
          <p className="chat-composer chat-composer-hint">
            {direct ? texts.conversation.partnerDeactivated(name) : texts.conversation.roomReadOnly}
          </p>
        )
        : <MessageComposer recipient={`${direct ? '@' : '#'}${name}`} roomId={chat.kind === 'room' ? chat.id : undefined} onSend={send} />}
      {canModerate && <RemoveMessageDialog message={removing} onRemove={remove} onClose={() => setRemoving(null)} />}
    </section>
  );
}
