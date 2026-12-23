'use client';

import { fullName, type ChatPerson } from '@/domain/chat-targets';
import { Avatar } from './avatar';

// The list of people that opens above a text field while a name is typed after "@". The field keeps the focus and
// points at the active option with `aria-activedescendant`; the option ids are `${id}-${person.id}`.
export function SuggestionList({ id, label, people, active, onPick }: {
  id: string; label: string; people: readonly ChatPerson[]; active: number; onPick: (person: ChatPerson) => void;
}) {
  return (
    <ul id={id} className="suggestion-list" role="listbox" aria-label={label}>
      {people.map((person, index) => (
        <li
          key={person.id} id={`${id}-${person.id}`} role="option" aria-selected={index === active}
          className="suggestion-option"
          // Keeps the focus in the field.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onPick(person)}
        >
          <Avatar id={person.id} size="sm">{person.initials}</Avatar>
          <bdi className="suggestion-nickname">{person.nickname}</bdi>
          <span className="suggestion-full">{fullName(person)}</span>
        </li>
      ))}
    </ul>
  );
}
