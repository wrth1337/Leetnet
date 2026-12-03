'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { fullName, type ChatPerson } from '@/domain/chat-targets';
import { matchesName } from '@/domain/participant-search';
import { Button, FormField, IconButton } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';
import { BackIcon } from '@/ui/icons';

// "Neuer Chat": replaces the chat list. The focus stays in the field; the arrow keys move through the people.
export function PersonSearch({ onSelect, onBack }: { onSelect: (person: ChatPerson) => void; onBack: () => void }) {
  const [people, setPeople] = useState<ChatPerson[] | 'loading' | 'error'>('loading');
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
        const data = await response.json() as { people: ChatPerson[] };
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
      <div className="chat-sidebar-head chat-search-head">
        <IconButton label="Zurück" onClick={onBack}><BackIcon /></IconButton>
        <h2 id="chat-list-title">Neuer Chat</h2>
      </div>
      <div className="chat-search">
        <FormField
          ref={field} id="chat-people-search" label="Personen suchen" hideLabel type="search" placeholder="Personen suchen"
          autoComplete="off" role="combobox" aria-expanded="true" aria-controls="chat-people"
          aria-activedescendant={selected ? `chat-person-${selected.id}` : undefined}
          value={query}
          onChange={(event) => { setQuery(event.target.value); setActive(0); }}
          onKeyDown={onKeyDown}
        />
      </div>
      <div className="chat-list">
        <ul ref={list} id="chat-people" className="chat-entries" role="listbox" aria-label="Personen">
          {matches.map((person) => (
            <li
              key={person.id} id={`chat-person-${person.id}`} role="option" aria-selected={person === selected}
              className="chat-entry chat-person"
              // Keeps the focus in the search field.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onSelect(person)}
            >
              <span className="avatar avatar-small" aria-hidden="true">{person.initials}</span>
              <span className="chat-person-names">
                <span className="chat-entry-name">{person.nickname}</span>
                <span className="chat-person-full">{fullName(person)}</span>
              </span>
            </li>
          ))}
        </ul>
        {people === 'loading' && <p className="chat-empty" role="status">Personen werden geladen …</p>}
        {people === 'error' && (
          <div className="chat-notice">
            <Notice kind="error">Die Personen konnten nicht geladen werden.</Notice>
            <Button onClick={() => { setPeople('loading'); setAttempt((value) => value + 1); }}>Erneut versuchen</Button>
          </div>
        )}
        {Array.isArray(people) && matches.length === 0 && <p className="chat-empty" role="status">Keine Personen gefunden.</p>}
      </div>
    </>
  );
}
