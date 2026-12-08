'use client';

import { useState } from 'react';
import { canAddMember, canRemoveMember } from '@/domain/group-protection';
import { filterParticipants } from '@/domain/participant-search';
import { sortParticipants, type MemberSort, type MemberSortKey } from '@/domain/participant-sort';
import { Dialog, useDialogBusy } from '@/ui/components/dialog';
import { Button } from '@/ui/components/button';
import { FormField } from '@/ui/components/form';
import type { Candidate, Group, Member, Message } from './group-types';
import { Actions } from '@/ui/components/dialog-action';
import { Notice } from '@/ui/components/notice';

type ChangeMember = (group: Group, intent: 'add-member' | 'remove-member', member: Member) => Promise<Message>;

const columns: { key: MemberSortKey; label: string }[] = [
  { key: 'nickname', label: 'Nickname' },
  { key: 'name', label: 'Name' },
  { key: 'member', label: 'Mitglied' },
];

// One table of all accounts: search, sort, and add or remove each person without closing the dialog.
export function MembersDialog({ group, participants, onClose, onChangeMember }: {
  group: Group | null;
  participants: readonly Candidate[] | null;
  onClose: () => void;
  onChangeMember: ChangeMember;
}) {
  return (
    <Dialog open={group !== null} title="Mitglieder verwalten" size="wide" onClose={onClose}>
      {group && <Body group={group} participants={participants} onClose={onClose} onChangeMember={onChangeMember} />}
    </Dialog>
  );
}

function Body({ group, participants, onClose, onChangeMember }: {
  group: Group;
  participants: readonly Candidate[] | null;
  onClose: () => void;
  onChangeMember: ChangeMember;
}) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<MemberSort>({ key: 'nickname', direction: 'asc' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  useDialogBusy(busy);

  if (participants === null) {
    return (
      <>
        <Notice kind="error">Die Teilnehmerkonten konnten nicht geladen werden. Lade die Seite erneut, um Mitglieder zu verwalten.</Notice>
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }

  const members = new Map(group.members.map((member) => [member.id, member]));
  const isMember = (person: { id: string }) => members.has(person.id);
  // Accounts that cannot be added only show as members, so that they can still be removed.
  const everyone = participants.filter((person) => canAddMember(person) || isMember(person));
  const rows = sortParticipants(filterParticipants(everyone, { query, status: 'all' }), sort, isMember);

  async function change(person: Candidate) {
    setBusy(true);
    setMessage(null);
    const member = members.get(person.id);
    setMessage(await onChangeMember(group, member ? 'remove-member' : 'add-member', member ?? person));
    setBusy(false);
  }
  const toggleSort = (key: MemberSortKey) =>
    setSort((current) => ({ key, direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc' }));

  return (
    <>
      <p>Gruppe „{group.name}“ · {group.members.length === 1 ? '1 Mitglied' : `${group.members.length} Mitglieder`}</p>
      <FormField id="members-search" label="Suche nach Name oder Nickname" type="search" value={query}
        onChange={(event) => setQuery(event.target.value)} />
      {rows.length === 0
        ? <Notice kind="info">Kein Konto gefunden. Passe die Suche an.</Notice>
        : (
          <div className="member-table-scroll" tabIndex={0} role="region" aria-label="Konten">
            <table className="data-table data-table-cards member-table">
              <caption className="visually-hidden">Konten und ihre Mitgliedschaft in „{group.name}“</caption>
              <thead>
                <tr>
                  {columns.map(({ key, label }) => (
                    <th key={key} scope="col" aria-sort={sort.key === key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}>
                      <button type="button" className="sort-button" onClick={() => toggleSort(key)}>
                        {label}
                        <span aria-hidden="true">{sort.key === key ? (sort.direction === 'asc' ? ' ▲' : ' ▼') : ''}</span>
                      </button>
                    </th>
                  ))}
                  <th scope="col">Aktion</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((person) => {
                  const member = members.get(person.id);
                  return (
                    <tr key={person.id}>
                      <th scope="row"><code>{person.nickname}</code></th>
                      <td data-label="Name">{person.firstName} {person.lastName}{person.status === 'disabled' && ' (deaktiviert)'}</td>
                      <td data-label="Mitgliedschaft">{member ? 'Mitglied' : '–'}</td>
                      <td>
                        {!member
                          ? <Button type="button" disabled={busy} aria-label={`Hinzufügen: ${person.nickname}`} onClick={() => void change(person)}>Hinzufügen</Button>
                          : canRemoveMember(group.role, member)
                            ? <Button type="button" variant="danger" disabled={busy} aria-label={`Entfernen: ${person.nickname}`} onClick={() => void change(person)}>Entfernen</Button>
                            : <span>Nicht entfernbar</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      <div className="group-detail-message">
        {message && <Notice kind={message.kind === 'error' ? 'error' : 'success'}>{message.text}</Notice>}
      </div>
      <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
    </>
  );
}
