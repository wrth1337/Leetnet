'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { entryName, entryTarget, filterChats, findEntry, previewText, type ChatListEntry } from '@/domain/chat-list';
import { chatAddress, type ChatPerson, type ChatTargetRef } from '@/domain/chat-targets';
import { unreadCountOf } from '@/domain/unread';
import { IconButton } from '@/ui/components/button';
import { SearchField } from '@/ui/components/search-field';
import { Notice } from '@/ui/components/notice';
import { NewChatIcon, RoomIcon } from '@/ui/icons';
import { useRealtime } from '@/ui/realtime/connection';
import { ChatConnectionStatus } from './chat-connection-status';
import { ChatEntry } from './chat-entry';
import { useChats } from './chat-list-context';
import { FavoriteButton } from './favorite-button';
import { PersonSearch } from './person-search';
import { useUnreadChats } from './unread-chats';
import { useNow } from '@/ui/components/use-now';
import { EmptyState } from '@/ui/components/empty-state';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

// The left column: the chat list, or the person search while a new chat is being started.
export function ChatSidebar({ ownId }: { ownId: string }) {
  const language = useLanguage();
  const texts = useTexts().chat;
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const { chats, setFavorite } = useChats();
  const [failed, setFailed] = useState(false);
  // The star that has to get the focus back once its entry has moved to the other section.
  const movingStar = useRef<{ target: ChatTargetRef; favorite: boolean } | null>(null);
  const now = useNow();
  const unread = useUnreadChats();
  const { status } = useRealtime();
  const matches = filterChats(chats, query);
  const favorites = matches.filter((entry) => entry.favorite);
  const others = matches.filter((entry) => !entry.favorite);
  const router = useRouter();
  const pathname = usePathname();
  const sidebar = useRef<HTMLElement>(null);
  const returnFocus = useRef(false);

  // Strg/Cmd+K starts a new chat, as long as the list column is visible.
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (!sidebar.current?.getClientRects().length) return;
      event.preventDefault();
      setSearching(true);
      document.getElementById('chat-people-search')?.focus();
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  useEffect(() => {
    if (searching || !returnFocus.current) return;
    returnFocus.current = false;
    sidebar.current?.querySelector<HTMLButtonElement>('[data-new-chat]')?.focus();
  }, [searching]);

  useLayoutEffect(() => {
    const moving = movingStar.current;
    if (!moving || findEntry(chats, moving.target)?.favorite !== moving.favorite) return;
    movingStar.current = null;
    const star = sidebar.current?.querySelector<HTMLButtonElement>(`[data-favorite="${chatAddress(moving.target)}"]`);
    // Not if the user has moved on meanwhile.
    if (!document.activeElement || document.activeElement === document.body) star?.focus();
  }, [chats]);

  const toggleFavorite = async (entry: ChatListEntry) => {
    const target = entryTarget(entry);
    movingStar.current = { target, favorite: !entry.favorite };
    setFailed(false);
    if (await setFavorite(target, !entry.favorite)) return;
    movingStar.current = null;
    setFailed(true);
  };

  const entries = (list: ChatListEntry[], labelledBy: string) => (
    <ul className="chat-entries" aria-labelledby={labelledBy}>
      {list.map((entry) => (
        <ChatEntry
          key={chatAddress(entryTarget(entry))}
          address={chatAddress(entryTarget(entry))}
          name={entryName(entry)}
          avatar={entry.kind === 'room' ? <RoomIcon /> : entry.partner.initials}
          avatarId={entry.kind === 'room' ? undefined : entry.partner.id}
          preview={previewText(language, entry, ownId)}
          removed={entry.lastMessage?.body === null}
          time={entry.lastMessage?.createdAt}
          now={now}
          unread={unreadCountOf(unread, entryTarget(entry))}
          isDefault={entry.kind === 'room' && entry.isSystem}
          star={(
            <FavoriteButton target={entryTarget(entry)} favorite={entry.favorite} onToggle={() => void toggleFavorite(entry)} />
          )}
        />
      ))}
    </ul>
  );

  const back = () => {
    returnFocus.current = true;
    setSearching(false);
  };

  const select = (person: ChatPerson) => {
    setSearching(false);
    const address = chatAddress({ kind: 'direct', accountId: person.id });
    // A newly opened conversation takes the focus itself; the open one has to get it back.
    if (pathname === address) document.getElementById('chat-message')?.focus();
    else router.push(address);
  };

  return (
    <section ref={sidebar} className="chat-sidebar" aria-labelledby="chat-list-title">
      {searching ? <PersonSearch onSelect={select} onBack={back} /> : (
        <>
          <div className="chat-sidebar-head">
            <h2 id="chat-list-title">{texts.sidebar.chats}</h2>
            <IconButton variant="ghost" size="sm" label={texts.sidebar.newChat} data-new-chat aria-keyshortcuts="Control+K Meta+K" onClick={() => setSearching(true)}>
              <NewChatIcon />
            </IconButton>
          </div>
          {/* The conversation head shows the status; narrow screens hide it behind the list, but not a lost sign-in or a refused connection. */}
          {(status === 'signed-out' || status === 'limited') && <div className="chat-list-signed-out"><ChatConnectionStatus /></div>}
          <SearchField
            id="chat-search" label={texts.sidebar.search} value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.preventDefault();
              setQuery('');
            }}
          />
          <div className="chat-list">
            {failed && <Notice kind="error">{texts.favorite.failed}</Notice>}
            {favorites.length > 0 && (
              <>
                <h3 id="chat-favorites-title" className="chat-section-title">{texts.sidebar.favorites}</h3>
                {entries(favorites, 'chat-favorites-title')}
                {others.length > 0 && <h3 id="chat-others-title" className="chat-section-title">{texts.sidebar.allChats}</h3>}
              </>
            )}
            {others.length > 0 && entries(others, favorites.length > 0 ? 'chat-others-title' : 'chat-list-title')}
            {matches.length === 0 && <EmptyState compact role="status" className="chat-empty">{texts.sidebar.noMatches(query.trim())}</EmptyState>}
          </div>
        </>
      )}
    </section>
  );
}
