'use client';

import { lazyDialog } from '@/ui/components/lazy-dialog';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import type { GroupColor } from '@/domain/group-colors';
import { canAddMember, canRemoveMember, type GroupRole } from '@/domain/group-protection';
import { isProtectedParticipant } from '@/domain/participant-protection';
import { filterParticipants, type StatusFilter } from '@/domain/participant-search';
import { accountsWithSharedSeat } from '@/domain/seat';
import { AppLink } from '@/ui/components/app-link';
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
import { RowMenu } from '@/ui/components/row-menu';
import { StatusDot } from '@/ui/components/status-dot';
import { useListSelection } from '@/ui/components/use-list-selection';
import { EditIcon, KeyIcon, LockIcon, ParticipantsIcon, SeatIcon, TrashIcon, UnlockIcon } from '@/ui/icons';
import { useTexts } from '@/ui/i18n/language-provider';
import { AdminHeader } from './admin-header';
import type { Message } from './group-types';
import { postMembership, type MembershipIntent } from './membership';
import type { DialogParticipant, StatusChange } from './participant-dialogs';

const CreateParticipantDialog = lazyDialog(() => import('./participant-dialogs').then((m) => m.CreateParticipantDialog), (props) => props.open);
const DeleteDialog = lazyDialog(() => import('./participant-dialogs').then((m) => m.DeleteDialog), (props) => props.participant !== null);
const EditNamesDialog = lazyDialog(() => import('./participant-dialogs').then((m) => m.EditNamesDialog), (props) => props.participant !== null);
const EditSeatDialog = lazyDialog(() => import('./participant-dialogs').then((m) => m.EditSeatDialog), (props) => props.participant !== null);
const ResetPasswordDialog = lazyDialog(() => import('./participant-dialogs').then((m) => m.ResetPasswordDialog), (props) => props.participant !== null);
const StatusDialog = lazyDialog(() => import('./participant-dialogs').then((m) => m.StatusDialog), (props) => props.change !== null);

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

const fullName = (person: Participant) => `${person.firstName} ${person.lastName}`;
const initials = (person: Participant) => `${person.firstName.charAt(0)}${person.lastName.charAt(0)}`.toUpperCase();
const groupsOf = (person: Participant, groups: readonly ParticipantGroup[]) =>
  groups.filter((group) => person.groupIds.includes(group.id));

export function ParticipantsView({ currentAccountId, data }: { currentAccountId: string; data: Data | null }) {
  const texts = useTexts().admin;
  if (data === null) {
    return (
      <div className="admin-column">
        <AdminHeader view="participants" />
        <Notice kind="error">{texts.participantsLoadFailed}</Notice>
      </div>
    );
  }
  return <ParticipantsContent currentAccountId={currentAccountId} data={data} />;
}

function ParticipantsContent({ currentAccountId, data }: { currentAccountId: string; data: Data }) {
  const allTexts = useTexts().admin;
  const texts = allTexts.participants;
  const statusOptions = [
    { value: 'all', label: texts.all },
    { value: 'active', label: texts.active },
    { value: 'disabled', label: texts.disabled },
  ] as const;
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
    const result = await postMembership(allTexts.groups, group, intent, person);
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
              <ButtonLink href="/admin/participants/import">{texts.import}</ButtonLink>
              <Button variant="primary" type="button" onClick={() => setOpen({ kind: 'create' })}>{texts.create}</Button>
            </>
          )} />
        <div className="filter-bar">
          <FormField id="participant-search" label={texts.search} hideLabel placeholder={texts.filter} type="search"
            data-search-shortcut aria-keyshortcuts="/"
            value={query} onChange={(event) => setQuery(event.target.value)} />
          <FilterMenu label={texts.status} value={status} options={statusOptions} onChange={setStatus} />
          <FilterMenu label={texts.group} value={groupId ?? 'all'} onChange={setGroupFilter}
            options={[{ value: 'all', label: texts.all }, ...data.groups.map((group) => ({ value: group.id, label: group.name }))]} />
        </div>
        {visible.length === 0 && (
          <EmptyState compact role="status">{texts.nothingFound}</EmptyState>
        )}
        <ul className="list-rows" aria-label={texts.list} ref={selection.listRef} tabIndex={-1}>
          {visible.map((person) => (
            <ListRow key={person.id} {...selection.rowLink(person.id)} current={person.id === selected?.id}
              muted={person.status === 'disabled'}
              leading={<Avatar id={person.id} presence>{initials(person)}</Avatar>}
              title={fullName(person)}
              // Only the nickname is isolated: a right-to-left one must not move the seat.
              meta={(
                <>
                  @<bdi>{person.nickname}</bdi>
                  {person.seat !== null && texts.seatAfterHandle(person.seat)}
                  {sharedSeat.has(person.id) && <> <SharedSeatBadge /></>}
                </>
              )}
              trailing={<RowTags person={person} groups={data.groups} />}
              actions={<ParticipantRowMenu person={person} currentAccountId={currentAccountId} onOpen={setOpen} />} />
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

// What can be done with an account, for its row menu and its detail panel. The server rejects what is left out here.
function useParticipantActions(person: Participant, currentAccountId: string, onOpen: (open: Open) => void) {
  const texts = useTexts().admin.participants;
  const protectedAccount = isProtectedParticipant(person, currentAccountId);
  const active = person.status === 'active';
  const action = (label: string, Icon: () => ReactNode, open: Open, danger = false) =>
    ({ label, Icon, danger, run: () => onOpen(open) });
  return [
    action(texts.editNames, EditIcon, { kind: 'names', participant: person }),
    action(texts.editSeat, SeatIcon, { kind: 'seat', participant: person }),
    ...(active && person.id !== currentAccountId ? [action(texts.resetPassword, KeyIcon, { kind: 'password', participant: person })] : []),
    ...(protectedAccount ? [] : [
      active
        ? action(texts.deactivate, LockIcon, { kind: 'status', change: { participant: person, kind: 'disable' } })
        : action(texts.reactivate, UnlockIcon, { kind: 'status', change: { participant: person, kind: 'enable' } }),
      action(texts.deleteAccount, TrashIcon, { kind: 'delete', participant: person }, true),
    ]),
  ];
}

function ParticipantRowMenu({ person, currentAccountId, onOpen }: {
  person: Participant; currentAccountId: string; onOpen: (open: Open) => void;
}) {
  const texts = useTexts().admin.participants;
  const actions = useParticipantActions(person, currentAccountId, onOpen);
  return (
    <RowMenu name={fullName(person)}>
      <li><AppLink href={`/people/${person.id}`}><ParticipantsIcon />{texts.viewProfile}</AppLink></li>
      {actions.map(({ label, Icon, danger, run }) => (
        <li key={label}>
          <button type="button" className={danger ? 'menu-danger' : undefined} onClick={run}><Icon />{label}</button>
        </li>
      ))}
    </RowMenu>
  );
}

function SharedSeatBadge() {
  return <Badge tone="warning">{useTexts().admin.participants.sharedSeat}</Badge>;
}

// What sets an account apart: its roles and a deactivation. The default group every participant is in is left out.
function RowTags({ person, groups }: { person: Participant; groups: readonly ParticipantGroup[] }) {
  const texts = useTexts().admin.participants;
  const shown = groupsOf(person, groups).filter((group) => group.role !== 'participants');
  return (
    <>
      {shown.length > 0 && (
        <span className="chips">
          {shown.map((group) => <GroupTag key={group.id} color={group.color}>{group.name}</GroupTag>)}
        </span>
      )}
      {person.status === 'disabled' && <StatusDot>{texts.disabled}</StatusDot>}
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
  const texts = useTexts().admin.participants;
  const actions = useParticipantActions(person, currentAccountId, onOpen);
  return (
    <DetailPanel title={fullName(person)} headingRef={headingRef} back={back} onClose={onClose}
      avatar={<Avatar id={person.id} size="lg" presence>{initials(person)}</Avatar>}
      status={person.status === 'active'
        ? <StatusDot tone="success">{texts.active}</StatusDot>
        : <StatusDot>{texts.disabled}</StatusDot>}
      properties={[
        { term: texts.nickname, value: <code><bdi>{person.nickname}</bdi></code> },
        { term: texts.firstName, value: person.firstName },
        { term: texts.lastName, value: person.lastName },
        { term: texts.seat, value: person.seat === null ? '–' : <>{person.seat}{sharedSeat && <> <SharedSeatBadge /></>}</> },
      ]}
      actions={(
        <>
          <ButtonLink href={`/people/${person.id}`}><ParticipantsIcon />{texts.viewProfile}</ButtonLink>
          {actions.map(({ label, Icon, danger, run }) => (
            <Button key={label} variant={danger ? 'danger' : undefined} type="button" onClick={run}><Icon />{label}</Button>
          ))}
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
  const texts = useTexts().admin.participants;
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
      <h3 id="participant-groups-title" ref={headingRef} tabIndex={-1}>{texts.groups}</h3>
      <div className="membership-row">
        <Chips label={texts.groupsOf(person.nickname)}>
          {memberOf.map((group) => (
            <GroupChip key={group.id} color={group.color}
              remove={canRemoveMember(group.role, person)
                ? { label: texts.removeFrom(group.name), disabled: busy, onRemove: () => void change(group, 'remove-member') }
                : undefined}>
              {group.name}
            </GroupChip>
          ))}
        </Chips>
        {canAddMember(person) && (
          <DisclosureMenu floating className="membership-menu" buttonClassName="button button-ghost button-sm" label={texts.addGroup}>
            {others.length === 0
              ? <li className="menu-hint">{texts.inAllGroups}</li>
              : others.map((group) => (
                <li key={group.id}>
                  <button type="button" disabled={busy} onClick={() => void change(group, 'add-member')}>{group.name}</button>
                </li>
              ))}
          </DisclosureMenu>
        )}
      </div>
      {!canAddMember(person) && <p className="detail-hint">{texts.noNewGroups}</p>}
      {result && <Notice kind={result.kind === 'error' ? 'error' : 'success'}>{result.text}</Notice>}
    </section>
  );
}
