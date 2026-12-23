'use client';

// State of the opened chat: history from HTTP, live messages and own messages that are being sent.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyRemovals, historyLimit, mergeMessages, restartHistory, stillPending,
  type ChatMessage, type SendRejection, type SyncPage,
} from '@/domain/chat-messages';
import { chatAddress, type ChatTargetRef } from '@/domain/chat-targets';
import { useRealtime } from '@/ui/realtime/connection';
import type { MessageReaction } from '@/domain/reactions';
import { createClientMessageId, emitMessage } from './send-message';

// `rejection` is why the server refused the last attempt; unset if it did not answer.
export type PendingMessage = {
  clientMessageId: string; body: string; createdAt: string; status: 'sending' | 'failed'; rejection?: SendRejection;
  // The accounts the text may mention; the server decides which of them stay.
  mentions?: string[];
};

type History = { messages: ChatMessage[]; complete: boolean; firstUnreadId?: string };

// A live message as the server distributes it; direct ones name both participants.
export type LiveMessage = { chat: { kind: string; id: string }; message: ChatMessage; participantIds?: string[] };

export type LiveReactions = { chat: { kind: string; id: string }; messageId: string; reactions: MessageReaction[] };

export type LiveRemoval = { chat: { kind: string; id: string }; messageId: string };

async function fetchMessages<Page>(address: string, query = ''): Promise<Page> {
  const response = await fetch(`${address}/messages${query}`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`History request failed with ${response.status}.`);
  return await response.json() as Page;
}

const fetchHistory = (address: string, before?: string) =>
  fetchMessages<History>(address, before ? `?before=${before}` : '');

// `isFollowing` tells whether the reader sees what arrives: the tab is visible and the history is at its end.
export function useChatMessages(kind: ChatTargetRef['kind'], id: string, ownId: string, isFollowing: () => boolean) {
  // `id` names the room, or the partner of a direct conversation.
  const address = chatAddress(kind === 'room' ? { kind, id } : { kind, accountId: id });
  const { socket } = useRealtime();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [complete, setComplete] = useState(false);
  const [older, setOlder] = useState<'idle' | 'loading' | 'error'>('idle');
  const [attempt, setAttempt] = useState(0);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const loadingOlder = useRef(false);
  // Set from a reconnect until what was missed is loaded.
  const [gap, setGap] = useState(false);
  // Where the new messages start: as unread when the chat was opened, otherwise the first that arrived unseen.
  // It stays until the conversation is left.
  const [unreadOnOpen, setUnreadOnOpen] = useState<string | null>(null);
  const [unreadSince, setUnreadSince] = useState<string | null>(null);

  // The loaded messages as last rendered, for event handlers.
  const loaded = useRef<ChatMessage[]>([]);
  useEffect(() => { loaded.current = messages; }, [messages]);
  // Counts the times the oldest loaded messages changed other than by paging; an older page requested before
  // then no longer fits.
  const restarts = useRef(0);

  // Drops all but the newest messages. Only for a reader at the end of the history, who does not see the others.
  const trim = useCallback((incoming: readonly ChatMessage[] = []) => {
    const all = mergeMessages(loaded.current, incoming);
    if (all.length <= historyLimit) return;
    restarts.current++;
    setMessages((current) => current.slice(-historyLimit));
    // Otherwise a confirmed own message that is dropped would count as still being sent.
    setPending((current) => stillPending(current, all, ownId));
    setComplete(false);
  }, [ownId]);

  // Subscribed before the history is requested, so nothing falls between the two.
  useEffect(() => {
    if (!socket) return;
    const receive = ({ chat, message, participantIds }: LiveMessage) => {
      const here = chat.kind === kind && (kind === 'room' ? chat.id === id : participantIds?.includes(id));
      if (!here) return;
      if (message.sender.id !== ownId && !isFollowing()) setUnreadSince((first) => first ?? message.id);
      setMessages((current) => mergeMessages(current, [message]));
      if (isFollowing()) trim([message]);
    };
    socket.on('chat:message', receive);
    return () => { socket.off('chat:message', receive); };
  }, [socket, kind, id, ownId, isFollowing, trim]);

  // Also runs once the first connection is up: messages sent before it was are only in the history.
  useEffect(() => {
    let cancelled = false;
    fetchHistory(address).then(
      (page) => {
        if (cancelled) return;
        setMessages((current) => mergeMessages(current, page.messages));
        setComplete((known) => known || page.complete);
        setUnreadOnOpen((first) => first ?? page.firstUnreadId ?? null);
        setStatus('ready');
      },
      () => {
        if (!cancelled) setStatus((current) => current === 'ready' ? current : 'error');
      },
    );
    return () => { cancelled = true; };
  }, [address, socket, attempt]);

  const oldestId = messages[0]?.id;

  // The hook receives the socket once it first connected, so "connect" here means it connected again.
  // The server checked session and rights anew; messages and removals of the gap are only in the database.
  useEffect(() => {
    if (!socket) return;
    let latest = 0;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const catchUp = async (delay: number) => {
      clearTimeout(retry);
      setGap(true);
      const request = ++latest;
      const current = () => !cancelled && request === latest;
      try {
        const since = loaded.current[0]?.id;
        const page = since ? await fetchMessages<SyncPage>(address, `?since=${since}`) : null;
        // Removals replace the content, missed messages are added, each once.
        if (page?.upToDate) {
          if (!current()) return;
          setMessages((shown) => mergeMessages(shown, page.messages));
          setGap(false);
          return;
        }
        // Nothing loaded yet, or more was missed than one request returns.
        const newest = await fetchHistory(address);
        if (!current()) return;
        restarts.current++;
        setMessages((shown) => restartHistory(shown, newest.messages));
        setComplete(newest.complete);
        setStatus('ready');
        setGap(false);
      } catch (error) {
        // The shown history stays and is asked for again; a chat that is no longer readable leaves the list.
        console.error('Could not catch up with the chat:', error);
        if (current()) retry = setTimeout(() => void catchUp(Math.min(delay * 2, 30_000)), delay);
      }
    };
    const connected = () => void catchUp(1_000);
    socket.on('connect', connected);
    return () => {
      cancelled = true;
      clearTimeout(retry);
      socket.off('connect', connected);
    };
  }, [socket, address]);

  const retryLoading = () => {
    setStatus('loading');
    setAttempt((value) => value + 1);
  };

  const markRemoved = useCallback((messageId: string) => {
    setRemoved((current) => new Set(current).add(messageId));
  }, []);

  // Only rooms are moderated.
  useEffect(() => {
    if (!socket || kind !== 'room') return;
    const receive = ({ chat, messageId }: LiveRemoval) => {
      if (chat.id === id) markRemoved(messageId);
    };
    socket.on('chat:removed', receive);
    return () => { socket.off('chat:removed', receive); };
  }, [socket, kind, id, markRemoved]);

  // The complete state of a message's reactions replaces what is shown. The event goes to the readers of the room or to
  // both participants, so a direct chat checks nothing more; an unknown message id is ignored.
  const setReactions = useCallback((messageId: string, reactions: MessageReaction[]) => {
    setMessages((current) => current.map((message) => message.id === messageId && message.body !== null ? { ...message, reactions } : message));
  }, []);

  useEffect(() => {
    if (!socket) return;
    const receive = ({ messageId, reactions }: LiveReactions) => setReactions(messageId, reactions);
    socket.on('chat:reactions', receive);
    return () => { socket.off('chat:reactions', receive); };
  }, [socket, setReactions]);

  // Toggles the account's reaction. The answer carries the new state, so it shows without waiting for the event.
  const react = useCallback(async (messageId: string, emoji: string) => {
    if (!socket?.connected) return;
    try {
      const reply = await socket.timeout(10_000).emitWithAck('chat:react', { messageId, emoji }) as
        { ok: true; messageId: string; reactions: MessageReaction[] } | { ok: false };
      if (reply.ok) setReactions(reply.messageId, reply.reactions);
    } catch (error) {
      console.error('Could not react to the message:', error);
    }
  }, [socket, setReactions]);

  // Moderation of a room message; false: not removed.
  const remove = async (messageId: string) => {
    try {
      const response = await fetch(`${address}/messages/${messageId}`, { method: 'DELETE' });
      if (!response.ok) throw new Error(`Removal request failed with ${response.status}.`);
    } catch (error) {
      console.error('Could not remove the message:', error);
      return false;
    }
    // Shown without waiting for the live connection.
    markRemoved(messageId);
    return true;
  };

  const loadOlder = useCallback(() => {
    if (!oldestId || loadingOlder.current) return;
    loadingOlder.current = true;
    setOlder('loading');
    const restart = restarts.current;
    fetchHistory(address, oldestId).then(
      (page) => {
        if (restart !== restarts.current) return setOlder('idle');
        setMessages((current) => mergeMessages(current, page.messages));
        setComplete(page.complete);
        setOlder('idle');
      },
      () => setOlder('error'),
    ).finally(() => { loadingOlder.current = false; });
  }, [address, oldestId]);

  const deliver = async ({ clientMessageId, body, mentions }: { clientMessageId: string; body: string; mentions?: string[] }) => {
    const mark = (next: PendingMessage['status'], rejection?: SendRejection) => setPending((current) =>
      current.map((entry) => entry.clientMessageId === clientMessageId ? { ...entry, status: next, rejection } : entry));
    mark('sending');
    if (!socket?.connected) return mark('failed');
    try {
      const reply = await emitMessage(socket, kind === 'room' ? { kind, id } : { kind, accountId: id }, clientMessageId, body, mentions);
      if (!reply.ok) return mark('failed', reply.error);
      setMessages((current) => mergeMessages(current, [reply.message]));
    } catch {
      mark('failed');
    }
  };

  const send = (body: string, mentions: string[]) => {
    const entry: PendingMessage = {
      clientMessageId: createClientMessageId(), body, createdAt: new Date().toISOString(), status: 'sending',
      mentions: kind === 'room' ? mentions : [],
    };
    setPending((current) => [...current, entry]);
    void deliver(entry);
  };

  const shown = useMemo(() => applyRemovals(messages, removed), [messages, removed]);

  return {
    status, complete, older, loadOlder, retryLoading, send, remove, react, trim, gap,
    messages: shown,
    firstNewId: unreadOnOpen ?? unreadSince,
    // A repeated send keeps its id, so a message that did arrive is not stored twice.
    resend: (entry: PendingMessage) => void deliver(entry),
    // Confirmed messages drop out, no matter whether the confirmation or the live delivery came first.
    pending: stillPending(pending, messages, ownId),
  };
}
