'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { canDeleteGroup, canRemoveMember, canRenameGroup } from '@/domain/group-protection';
import { Button, IconButton } from '@/ui/components/form';
import { EditIcon, RemoveMemberIcon, TrashIcon } from '@/ui/icons';
import { groupsHref, type Candidate, type Group, type Member, type Message } from './group-types';
import { CreateGroupDialog, DeleteGroupDialog, RenameGroupDialog } from './group-dialogs';
import { MembersDialog } from './members-dialog';
import { postForm } from './post-form';
import { Notice } from '@/ui/components/notice';

type OpenDialog = 'create' | 'rename' | 'delete' | 'members' | null;

const personLabel = (person: Member) => `${person.nickname} (${person.firstName} ${person.lastName})`;
const memberCount = (count: number) => count === 1 ? '1 Mitglied' : `${count} Mitglieder`;
const groupHref = (id: string) => `${groupsHref}?group=${encodeURIComponent(id)}`;
const isNarrow = () => window.matchMedia('(max-width: 800px)').matches;

export function GroupsView({ groups, participants }: {
  groups: readonly Group[] | null;
  participants: readonly Candidate[] | null;
}) {
  if (groups === null) {
    return (
      <section className="panel">
        <div className="panel-content"><Notice kind="error">Die Gruppen konnten nicht geladen werden. Lade die Seite erneut.</Notice></div>
      </section>
    );
  }
  return <GroupsContent groups={groups} participants={participants} />;
}

function GroupsContent({ groups, participants }: {
  groups: readonly Group[];
  participants: readonly Candidate[] | null;
}) {
  const router = useRouter();
  // The server state is the source of truth; the local copy only shows a change before the refresh arrives.
  const [source, setSource] = useState(groups);
  const [local, setLocal] = useState(groups);
  if (groups !== source) {
    setSource(groups);
    setLocal(groups);
  }
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const refresh = () => router.refresh();
  const close = () => setDialog(null);

  // The chosen group lives in the address. Without a valid one, wide windows show the first group and
  // narrow windows show the list.
  const requestedId = useSearchParams().get('group');
  const requested = local.find((group) => group.id === requestedId) ?? null;
  const selected = requested ?? local[0] ?? null;
  const view = requested ? 'detail' : 'list';

  // On narrow windows the group and the list replace each other: move the focus into the new view.
  const previousView = useRef(view);
  useEffect(() => {
    if (previousView.current === view) return;
    previousView.current = view;
    if (!isNarrow()) return;
    (view === 'detail' ? headingRef.current : listRef.current)?.focus();
  }, [view]);

  function navigate(href: string) {
    window.history.pushState(null, '', href);
  }
  // A plain click switches the group in place, so the page neither reloads nor scrolls; the address is kept.
  function follow(event: MouseEvent<HTMLAnchorElement>, href: string) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(href);
  }

  // Adds or removes a member and returns the outcome for the caller to show where the action started.
  async function changeMember(group: Group, intent: 'add-member' | 'remove-member', member: Member): Promise<Message> {
    const form = new FormData();
    form.set('intent', intent);
    form.set('accountId', member.id);
    const { ok, data } = await postForm(`/admin/api/groups/${group.id}`, form);
    if (!ok) return { kind: 'error', text: data.error ?? 'Die Änderung konnte nicht gespeichert werden.' };
    setLocal((current) => current.map((entry) => entry.id !== group.id ? entry : {
      ...entry,
      members: intent === 'add-member'
        ? [...entry.members.filter((existing) => existing.id !== member.id), member]
        : entry.members.filter((existing) => existing.id !== member.id),
    }));
    refresh();
    return {
      kind: 'ok',
      text: intent === 'add-member' ? `${member.nickname} gehört jetzt zu „${group.name}“.` : `${member.nickname} wurde aus „${group.name}“ entfernt.`,
    };
  }

  return (
    <section className="panel groups-panel" aria-labelledby="permission-groups-title">
      <div className="panel-heading">
        <h2 id="permission-groups-title">Gruppen und Mitglieder</h2>
      </div>
      <div className="groups-workspace" data-view={view}>
        <div className="groups-sidebar">
          <div className="admin-toolbar">
            <Button type="button" onClick={() => setDialog('create')}>Gruppe anlegen</Button>
          </div>
          <ul className="group-list" aria-label="Gruppen" ref={listRef} tabIndex={0}>
            {local.map((group) => (
              <li key={group.id}>
                <a href={groupHref(group.id)} className="group-list-item" aria-current={group.id === selected?.id ? 'true' : undefined}
                  onClick={(event) => follow(event, groupHref(group.id))}>
                  <span>{group.name}</span>
                  <span className="group-list-meta">
                    {memberCount(group.members.length)}{group.role !== 'custom' && ' · Standardgruppe'}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
        {selected && (
          <GroupDetail key={selected.id} group={selected}
            headingRef={headingRef} onBack={(event) => follow(event, groupsHref)}
            onRename={() => setDialog('rename')} onDelete={() => setDialog('delete')}
            onManageMembers={() => setDialog('members')} onChangeMember={changeMember} />
        )}
      </div>
      <CreateGroupDialog open={dialog === 'create'} onClose={close} onChanged={refresh}
        onCreated={(id) => navigate(groupHref(id))} />
      <MembersDialog group={dialog === 'members' && selected ? selected : null} participants={participants}
        onClose={close} onChangeMember={changeMember} />
      <RenameGroupDialog group={dialog === 'rename' && selected ? toDialogGroup(selected) : null} onClose={close} onChanged={refresh} />
      <DeleteGroupDialog group={dialog === 'delete' && selected ? toDialogGroup(selected) : null} onClose={close} onChanged={refresh} />
    </section>
  );
}

const toDialogGroup = (group: Group) => ({ id: group.id, name: group.name, memberCount: group.members.length });

function GroupDetail({ group, headingRef, onBack, onRename, onDelete, onManageMembers, onChangeMember }: {
  group: Group;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onBack: (event: MouseEvent<HTMLAnchorElement>) => void;
  onRename: () => void;
  onDelete: () => void;
  onManageMembers: () => void;
  onChangeMember: (group: Group, intent: 'add-member' | 'remove-member', member: Member) => Promise<Message>;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Message | null>(null);
  async function remove(member: Member) {
    setBusy(true);
    setResult(null);
    setResult(await onChangeMember(group, 'remove-member', member));
    setBusy(false);
  }

  return (
    <section aria-labelledby="group-detail-title" className="group-detail">
      <a href={groupsHref} className="group-back" onClick={onBack}>Zurück</a>
      <div className="group-detail-head">
        <div>
          <h3 id="group-detail-title" ref={headingRef} tabIndex={-1}>{group.name}</h3>
          {group.role !== 'custom' && <p>Standardgruppe</p>}
        </div>
        <div className="dialog-actions">
          {canRenameGroup(group.role) && <IconButton label={`Umbenennen: ${group.name}`} onClick={onRename}><EditIcon /></IconButton>}
          {canDeleteGroup(group.role) && <IconButton danger label={`Löschen: ${group.name}`} onClick={onDelete}><TrashIcon /></IconButton>}
        </div>
      </div>
      <div className="member-head">
        <h4>Mitglieder ({group.members.length})</h4>
        <Button type="button" onClick={onManageMembers}>Mitglieder hinzufügen</Button>
      </div>
      {group.members.length === 0 ? <p className="member-empty">Diese Gruppe hat keine Mitglieder.</p> : (
        <ul className="member-list" tabIndex={0} aria-label={`Mitglieder von ${group.name}`}>
          {group.members.map((member) => (
            <li key={member.id}>
              <span>{personLabel(member)}</span>
              {canRemoveMember(group.role, member) && (
                <IconButton disabled={busy} label={`${member.nickname} aus ${group.name} entfernen`}
                  onClick={() => void remove(member)}><RemoveMemberIcon /></IconButton>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="group-detail-message">
        {result && <Notice kind={result.kind === 'error' ? 'error' : 'success'}>{result.text}</Notice>}
      </div>
    </section>
  );
}
