'use client';

import { useState } from 'react';
import { canAddMember, canRemoveMember } from '@/domain/group-protection';
import { filterParticipants } from '@/domain/participant-search';
import { sortParticipants, type MemberSort, type MemberSortKey } from '@/domain/participant-sort';
import { Dialog, useDialogBusy } from '@/ui/components/dialog';
import { Button } from '@/ui/components/button';
import { FormField } from '@/ui/components/form';
import { plural } from '@/domain/i18n/plural';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';
import type { Candidate, Group, Member, Message } from './group-types';
import { Actions } from '@/ui/components/dialog-action';
import { Notice } from '@/ui/components/notice';

type ChangeMember = (group: Group, intent: 'add-member' | 'remove-member', member: Member) => Promise<Message>;

const columnKeys: MemberSortKey[] = ['nickname', 'name', 'member'];

// One table of all accounts: search, sort, and add or remove each person without closing the dialog.
export function MembersDialog({ group, participants, onClose, onChangeMember }: {
  group: Group | null;
  participants: readonly Candidate[] | null;
  onClose: () => void;
  onChangeMember: ChangeMember;
}) {
  const texts = useTexts().admin.members;
  return (
    <Dialog open={group !== null} title={texts.title} size="wide" onClose={onClose}>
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
  const language = useLanguage();
  const texts = useTexts().admin.members;
  const countForms = useTexts().admin.groups.memberCount;
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<MemberSort>({ key: 'nickname', direction: 'asc' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  useDialogBusy(busy);

  if (participants === null) {
    return (
      <>
        <Notice kind="error">{texts.loadFailed}</Notice>
        <Actions><Button type="button" onClick={onClose}>{texts.close}</Button></Actions>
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
      <p>{texts.summary(group.name, plural(language, group.members.length, countForms)(group.members.length))}</p>
      <FormField id="members-search" label={texts.search} type="search" value={query}
        onChange={(event) => setQuery(event.target.value)} />
      {rows.length === 0
        ? <Notice kind="info">{texts.none}</Notice>
        : (
          <div className="member-table-scroll" tabIndex={0} role="region" aria-label={texts.accounts}>
            <table className="data-table data-table-cards member-table">
              <caption className="visually-hidden">{texts.caption(group.name)}</caption>
              <thead>
                <tr>
                  {columnKeys.map((key) => (
                    <th key={key} scope="col" aria-sort={sort.key === key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}>
                      <button type="button" className="sort-button" onClick={() => toggleSort(key)}>
                        {texts.columns[key]}
                        <span aria-hidden="true">{sort.key === key ? (sort.direction === 'asc' ? ' ▲' : ' ▼') : ''}</span>
                      </button>
                    </th>
                  ))}
                  <th scope="col">{texts.action}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((person) => {
                  const member = members.get(person.id);
                  return (
                    <tr key={person.id}>
                      <th scope="row"><code>{person.nickname}</code></th>
                      <td data-label={texts.columns.name}>{person.firstName} {person.lastName}{person.status === 'disabled' && texts.disabled}</td>
                      <td data-label={texts.membership}>{member ? texts.member : '–'}</td>
                      <td>
                        {!member
                          ? <Button type="button" disabled={busy} aria-label={texts.addNamed(person.nickname)} onClick={() => void change(person)}>{texts.add}</Button>
                          : canRemoveMember(group.role, member)
                            ? <Button type="button" variant="danger" disabled={busy} aria-label={texts.removeNamed(person.nickname)} onClick={() => void change(person)}>{texts.remove}</Button>
                            : <span>{texts.locked}</span>}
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
      <Actions><Button type="button" onClick={onClose}>{texts.close}</Button></Actions>
    </>
  );
}
