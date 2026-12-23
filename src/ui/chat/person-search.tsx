'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { fullName, type ChatPerson, type SearchedPerson } from '@/domain/chat-targets';
import { matchesName } from '@/domain/participant-search';
import { Button, IconButton } from '@/ui/components/button';
import { SearchField } from '@/ui/components/search-field';
import { BackIcon } from '@/ui/icons';
import { AdminBadge } from '@/ui/components/admin-badge';
import { Avatar } from '@/ui/components/avatar';
import { EmptyState } from '@/ui/components/empty-state';
import { Skeleton } from '@/ui/components/skeleton';
import { useTexts } from '@/ui/i18n/language-provider';

// "New chat": replaces the chat list. The focus stays in the field; the arrow keys move through the people.
export function PersonSearch({ onSelect, onBack }: { onSelect: (person: ChatPerson) => void; onBack: () => void }) {
  const texts = useTexts().chat;
  const [people, setPeople] = useState<SearchedPerson[] | 'loading' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => field.current?.focus(), []);

  useEffect(() => {
    let cancelled = false;
    fetch('/chat/people', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`People request failed with ${response.status}.`);
        const data = await response.json() as { people: SearchedPerson[] };
        if (!cancelled) setPeople(data.people);
      })
      .catch(() => { if (!cancelled) setPeople('error'); });
    return () => { cancelled = true; };
  }, [attempt]);

  const matches = Array.isArray(people) ? people.filter((person) => matchesName(person, query)) : [];
  const selected = matches[Math.min(active, matches.length - 1)];

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selected?.id]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((index) => Math.max(0, Math.min(matches.length - 1, Math.min(index, matches.length - 1) + step)));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (selected) onSelect(selected);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onBack();
    }
  };

  return (
    <>
      <div className="chat-sidebar-head">
        <IconButton variant="ghost" size="sm" label={texts.back} onClick={onBack}><BackIcon /></IconButton>
        <h2 id="chat-list-title">{texts.people.title}</h2>
      </div>
      <SearchField
        ref={field} id="chat-people-search" label={texts.people.search}
        role="combobox" aria-expanded="true" aria-controls="chat-people"
        aria-activedescendant={selected ? `chat-person-${selected.id}` : undefined}
        value={query}
        onChange={(event) => { setQuery(event.target.value); setActive(0); }}
        onKeyDown={onKeyDown}
      />
      <div className="chat-list">
        <ul ref={list} id="chat-people" className="chat-entries" role="listbox" aria-label={texts.people.list}>
          {matches.map((person) => (
            <li
              key={person.id} id={`chat-person-${person.id}`} role="option" aria-selected={person === selected}
              className="chat-entry chat-person"
              // Keeps the focus in the search field.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onSelect(person)}
            >
              <Avatar id={person.id} presence>{person.initials}</Avatar>
              <span className="chat-person-names">
                <span className="chat-person-head">
                  <bdi className="chat-entry-name">{person.nickname}</bdi>
                  {person.isAdmin && <AdminBadge />}
                </span>
                <span className="chat-person-line">
                  <span className="chat-person-full">{fullName(person)}</span>
                  {person.seat !== null && <span className="chat-person-seat">· {texts.people.seat(person.seat)}</span>}
                </span>
              </span>
            </li>
          ))}
        </ul>
        {people === 'loading' && <Skeleton rows={4} className="chat-skeleton" label={texts.people.loading} />}
        {people === 'error' && (
          <EmptyState
            kind="error" compact className="chat-empty"
            action={<Button onClick={() => { setPeople('loading'); setAttempt((value) => value + 1); }}>{texts.conversation.retry}</Button>}
          >
            {texts.people.loadFailed}
          </EmptyState>
        )}
        {Array.isArray(people) && matches.length === 0 && <EmptyState compact role="status" className="chat-empty">{texts.people.empty}</EmptyState>}
      </div>
    </>
  );
}
