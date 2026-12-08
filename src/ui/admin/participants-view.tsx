'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, type RefObject } from 'react';
import type { GroupColor } from '@/domain/group-colors';
import { canAddMember, canRemoveMember, type GroupRole } from '@/domain/group-protection';
import { isProtectedParticipant } from '@/domain/participant-protection';
import { filterParticipants, type StatusFilter } from '@/domain/participant-search';
import { accountsWithSharedSeat } from '@/domain/seat';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { Button, ButtonLink } from '@/ui/components/button';
import { Chips } from '@/ui/components/chip';
import { GroupChip, GroupTag } from '@/ui/components/group-chip';
import { DetailPanel } from '@/ui/components/detail-panel';
import { DisclosureMenu } from '@/ui/components/disclosure-menu';
import { EmptyState } from '@/ui/components/empty-state';
import { FilterMenu } from '@/ui/components/filter-menu';
import { FormField } from '@/ui/components/form';
import { ListRow } from '@/ui/components/list-row';
import { Notice } from '@/ui/components/notice';
import { StatusDot } from '@/ui/components/status-dot';
import { useListSelection } from '@/ui/components/use-list-selection';
import { EditIcon, KeyIcon, LockIcon, ParticipantsIcon, SeatIcon, TrashIcon, UnlockIcon } from '@/ui/icons';
import { AdminHeader } from './admin-header';
import type { Message } from './group-types';
import { postMembership, type MembershipIntent } from './membership';
import {
  CreateParticipantDialog,
  DeleteDialog,
  EditNamesDialog,
  EditSeatDialog,
  ResetPasswordDialog,
  StatusDialog,
  type DialogParticipant,
  type StatusChange,
} from './participant-dialogs';

type Participant = DialogParticipant & {
  seat: string | null;
  status: 'active' | 'disabled';
  isBuiltInAdmin: boolean;
  groupIds: readonly string[];
};

type ParticipantGroup = { id: string; name: string; color: GroupColor; role: GroupRole };

type Data = { participants: readonly Participant[]; groups: readonly ParticipantGroup[] };

type Open =
  | { kind: 'create' }
  | { kind: 'names'; participant: Participant }
  | { kind: 'seat'; participant: Participant }
  | { kind: 'password'; participant: Participant }
  | { kind: 'status'; change: StatusChange }
  | { kind: 'delete'; participant: Participant };

const listHref = '/admin/participants';
const statusOptions = [
  { value: 'all', label: 'Alle' },
  { value: 'active', label: 'Aktiv' },
  { value: 'disabled', label: 'Deaktiviert' },
] as const;

const fullName = (person: Participant) => `${person.firstName} ${person.lastName}`;
const initials = (person: Participant) => `${person.firstName.charAt(0)}${person.lastName.charAt(0)}`.toUpperCase();
const groupsOf = (person: Participant, groups: readonly ParticipantGroup[]) =>
  groups.filter((group) => person.groupIds.includes(group.id));

export function ParticipantsView({ currentAccountId, data }: { currentAccountId: string; data: Data | null }) {
  if (data === null) {
    return (
      <div className="admin-column">
        <AdminHeader view="participants" />
        <Notice kind="error">Die Teilnehmerkonten konnten nicht geladen werden. Lade die Seite erneut.</Notice>
      </div>
    );
  }
  return <ParticipantsContent currentAccountId={currentAccountId} data={data} />;
}

function ParticipantsContent({ currentAccountId, data }: { currentAccountId: string; data: Data }) {
  const router = useRouter();
  // The server state is the source of truth; the local copy only shows a change before the refresh arrives.
  const [source, setSource] = useState(data.participants);
  const [participants, setParticipants] = useState(data.participants);
  if (data.participants !== source) {
    setSource(data.participants);
    setParticipants(data.participants);
  }
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [groupFilter, setGroupFilter] = useState('all');
  const [open, setOpen] = useState<Open | null>(null);
  const selection = useListSelection(participants, listHref);
  const selected = selection.selected;
  const close = () => setOpen(null);
  const changed = () => router.refresh();
  // A deleted group no longer filters.
  const groupId = data.groups.some((group) => group.id === groupFilter) ? groupFilter : null;
  const visible = filterParticipants(participants, { query, status, groupId });
  // Over all accounts, so a filter does not hide that a seat is taken twice.
  const sharedSeat = accountsWithSharedSeat(participants);

  async function changeMembership(person: Participant, group: ParticipantGroup, intent: MembershipIntent): Promise<Message> {
    const result = await postMembership(group, intent, person);
    if (result.kind === 'ok') {
      setParticipants((current) => current.map((entry) => entry.id !== person.id ? entry : {
        ...entry,
        groupIds: intent === 'add-member'
          ? [...entry.groupIds.filter((id) => id !== group.id), group.id]
          : entry.groupIds.filter((id) => id !== group.id),
      }));
    }
    // After a rejection the refresh shows what the account really has.
    router.refresh();
    return result;
  }

  return (
    <div className="admin-split" data-view={selected ? 'detail' : 'list'}>
      <div className="admin-column">
        <AdminHeader view="participants" count={participants.length}
          action={(
            <>
              <ButtonLink href="/admin/participants/import">Importieren</ButtonLink>
              <Button variant="primary" type="button" onClick={() => setOpen({ kind: 'create' })}>Teilnehmer anlegen</Button>
            </>
          )} />
        <div className="filter-bar">
          <FormField id="participant-search" label="Suche nach Name oder Nickname" hideLabel placeholder="Filtern …" type="search"
            value={query} onChange={(event) => setQuery(event.target.value)} />
          <FilterMenu label="Status" value={status} options={statusOptions} onChange={setStatus} />
          <FilterMenu label="Gruppe" value={groupId ?? 'all'} onChange={setGroupFilter}
            options={[{ value: 'all', label: 'Alle' }, ...data.groups.map((group) => ({ value: group.id, label: group.name }))]} />
        </div>
        {visible.length === 0 && (
          <EmptyState compact role="status">Keine Konten gefunden. Passe die Suche oder die Filter an.</EmptyState>
        )}
        <ul className="list-rows" aria-label="Teilnehmerkonten" ref={selection.listRef} tabIndex={-1}>
          {visible.map((person) => (
            <ListRow key={person.id} {...selection.rowLink(person.id)} current={person.id === selected?.id}
              muted={person.status === 'disabled'}
              leading={<Avatar id={person.id}>{initials(person)}</Avatar>}
              title={fullName(person)}
              meta={person.seat === null ? `@${person.nickname}` : (
                <>{`@${person.nickname} · Platz ${person.seat}`}{sharedSeat.has(person.id) && <> <SharedSeatBadge /></>}</>
              )}
              trailing={<RowTags person={person} groups={data.groups} />} />
          ))}
        </ul>
      </div>
      {selected && (
        <ParticipantDetail key={selected.id} person={selected} sharedSeat={sharedSeat.has(selected.id)} groups={data.groups} currentAccountId={currentAccountId}
          headingRef={selection.headingRef} back={selection.back} onClose={selection.close}
          onOpen={setOpen} onChangeMembership={changeMembership} />
      )}
      <CreateParticipantDialog open={open?.kind === 'create'} onClose={close} onChanged={changed} />
      <EditNamesDialog participant={open?.kind === 'names' ? open.participant : null} onClose={close} onChanged={changed} />
      <EditSeatDialog participant={open?.kind === 'seat' ? open.participant : null} onClose={close} onChanged={changed} />
      <ResetPasswordDialog participant={open?.kind === 'password' ? open.participant : null} onClose={close} onChanged={changed} />
      <StatusDialog change={open?.kind === 'status' ? open.change : null} onClose={close} onChanged={changed} />
      <DeleteDialog participant={open?.kind === 'delete' ? open.participant : null} onClose={close} onChanged={changed} />
    </div>
  );
}

const SharedSeatBadge = () => <Badge tone="warning">doppelt</Badge>;

// What sets an account apart: its roles and a deactivation. The default group every participant is in is left out.
function RowTags({ person, groups }: { person: Participant; groups: readonly ParticipantGroup[] }) {
  const shown = groupsOf(person, groups).filter((group) => group.role !== 'participants');
  return (
    <>
      {shown.length > 0 && (
        <span className="chips">
          {shown.map((group) => <GroupTag key={group.id} color={group.color}>{group.name}</GroupTag>)}
        </span>
      )}
      {person.status === 'disabled' && <StatusDot>Deaktiviert</StatusDot>}
    </>
  );
}

function ParticipantDetail({ person, sharedSeat, groups, currentAccountId, headingRef, back, onClose, onOpen, onChangeMembership }: {
  person: Participant;
  sharedSeat: boolean;
  groups: readonly ParticipantGroup[];
  currentAccountId: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  back: ReturnType<typeof useListSelection>['back'];
  onClose: () => void;
  onOpen: (open: Open) => void;
  onChangeMembership: (person: Participant, group: ParticipantGroup, intent: MembershipIntent) => Promise<Message>;
}) {
  const protectedAccount = isProtectedParticipant(person, currentAccountId);
  return (
    <DetailPanel title={fullName(person)} headingRef={headingRef} back={back} onClose={onClose}
      avatar={<Avatar id={person.id} size="lg">{initials(person)}</Avatar>}
      status={person.status === 'active'
        ? <StatusDot tone="success">Aktiv</StatusDot>
        : <StatusDot>Deaktiviert</StatusDot>}
      properties={[
        { term: 'Nickname', value: <code>{person.nickname}</code> },
        { term: 'Vorname', value: person.firstName },
        { term: 'Nachname', value: person.lastName },
        { term: 'Platz', value: person.seat === null ? '–' : <>{person.seat}{sharedSeat && <> <SharedSeatBadge /></>}</> },
      ]}
      actions={(
        <>
          <ButtonLink href={`/people/${person.id}`}><ParticipantsIcon />Profil ansehen</ButtonLink>
          <Button type="button" onClick={() => onOpen({ kind: 'names', participant: person })}><EditIcon />Namen bearbeiten</Button>
          <Button type="button" onClick={() => onOpen({ kind: 'seat', participant: person })}><SeatIcon />Platz bearbeiten</Button>
          {person.status === 'active' && person.id !== currentAccountId && (
            <Button type="button" onClick={() => onOpen({ kind: 'password', participant: person })}><KeyIcon />Passwort neu setzen</Button>
          )}
          {/* The server rejects both actions for protected accounts as well. */}
          {!protectedAccount && (
            <>
              {person.status === 'active'
                ? <Button type="button" onClick={() => onOpen({ kind: 'status', change: { participant: person, kind: 'disable' } })}><LockIcon />Deaktivieren</Button>
                : <Button type="button" onClick={() => onOpen({ kind: 'status', change: { participant: person, kind: 'enable' } })}><UnlockIcon />Reaktivieren</Button>}
              <Button variant="danger" type="button" onClick={() => onOpen({ kind: 'delete', participant: person })}><TrashIcon />Konto löschen</Button>
            </>
          )}
        </>
      )}>
      <Memberships person={person} groups={groups} onChange={onChangeMembership} />
    </DetailPanel>
  );
}

function Memberships({ person, groups, onChange }: {
  person: Participant;
  groups: readonly ParticipantGroup[];
  onChange: (person: Participant, group: ParticipantGroup, intent: MembershipIntent) => Promise<Message>;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Message | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const memberOf = groupsOf(person, groups);
  const others = groups.filter((group) => !person.groupIds.includes(group.id));

  async function change(group: ParticipantGroup, intent: MembershipIntent) {
    if (busy) return;
    setBusy(true);
    setResult(null);
    // A removed chip takes its button with it: keep the focus in this section.
    if (intent === 'remove-member') headingRef.current?.focus();
    setResult(await onChange(person, group, intent));
    setBusy(false);
  }

  return (
    <section className="detail-section" aria-labelledby="participant-groups-title">
      <h3 id="participant-groups-title" ref={headingRef} tabIndex={-1}>Gruppen</h3>
      <div className="membership-row">
        <Chips label={`Gruppen von ${person.nickname}`}>
          {memberOf.map((group) => (
            <GroupChip key={group.id} color={group.color}
              remove={canRemoveMember(group.role, person)
                ? { label: `Aus ${group.name} entfernen`, disabled: busy, onRemove: () => void change(group, 'remove-member') }
                : undefined}>
              {group.name}
            </GroupChip>
          ))}
        </Chips>
        {canAddMember(person) && (
          <DisclosureMenu floating className="membership-menu" buttonClassName="button button-ghost button-sm" label="Gruppe hinzufügen">
            {others.length === 0
              ? <li className="menu-hint">Schon in allen Gruppen.</li>
              : others.map((group) => (
                <li key={group.id}>
                  <button type="button" disabled={busy} onClick={() => void change(group, 'add-member')}>{group.name}</button>
                </li>
              ))}
          </DisclosureMenu>
        )}
      </div>
      {!canAddMember(person) && <p className="detail-hint">Deaktivierte Konten erhalten keine neuen Gruppen.</p>}
      {result && <Notice kind={result.kind === 'error' ? 'error' : 'success'}>{result.text}</Notice>}
    </section>
  );
}
