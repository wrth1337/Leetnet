'use client';

import { lazyDialog } from '@/ui/components/lazy-dialog';
import { useRouter } from 'next/navigation';
import { useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';
import type { GroupColor } from '@/domain/group-colors';
import { plural } from '@/domain/i18n/plural';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';
import { canDeleteGroup, canRemoveMember, canRenameGroup } from '@/domain/group-protection';
import { Avatar } from '@/ui/components/avatar';
import { Button, IconButton } from '@/ui/components/button';
import { ListRow } from '@/ui/components/list-row';
import { useListSelection } from '@/ui/components/use-list-selection';
import { EditIcon, RemoveMemberIcon, TrashIcon } from '@/ui/icons';
import { ColorSwatches } from '@/ui/components/color-swatches';
import { GroupTag } from '@/ui/components/group-chip';
import { postForm } from '@/ui/components/post-form';
import { groupsHref, type Candidate, type Group, type Member, type Message } from './group-types';
import { AdminHeader } from './admin-header';
import { postMembership, type MembershipIntent } from './membership';
import { Notice } from '@/ui/components/notice';
import { EmptyState } from '@/ui/components/empty-state';

const CreateGroupDialog = lazyDialog(() => import('./group-dialogs').then((m) => m.CreateGroupDialog), (props) => props.open);
const DeleteGroupDialog = lazyDialog(() => import('./group-dialogs').then((m) => m.DeleteGroupDialog), (props) => props.group !== null);
const RenameGroupDialog = lazyDialog(() => import('./group-dialogs').then((m) => m.RenameGroupDialog), (props) => props.group !== null);
const MembersDialog = lazyDialog(() => import('./members-dialog').then((m) => m.MembersDialog), (props) => props.group !== null);

type OpenDialog = 'create' | 'rename' | 'delete' | 'members' | null;

// "3 members".
function useMemberCount() {
  const language = useLanguage();
  const forms = useTexts().admin.groups.memberCount;
  return (count: number) => plural(language, count, forms)(count);
}

export function GroupsView({ tabs, groups, participants }: {
  // The links between the views of "Permissions"; they stand below the head.
  tabs: ReactNode;
  groups: readonly Group[] | null;
  participants: readonly Candidate[] | null;
}) {
  const texts = useTexts().admin;
  if (groups === null) {
    return (
      <div className="admin-column">
        <AdminHeader view="permissions" />
        {tabs}
        <Notice kind="error">{texts.groupsLoadFailed}</Notice>
      </div>
    );
  }
  return <GroupsContent tabs={tabs} groups={groups} participants={participants} />;
}

function GroupsContent({ tabs, groups, participants }: {
  tabs: ReactNode;
  groups: readonly Group[];
  participants: readonly Candidate[] | null;
}) {
  const texts = useTexts().admin.groups;
  const memberCount = useMemberCount();
  const router = useRouter();
  // The server state is the source of truth; the local copy only shows a change before the refresh arrives.
  const [source, setSource] = useState(groups);
  const [local, setLocal] = useState(groups);
  if (groups !== source) {
    setSource(groups);
    setLocal(groups);
  }
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const refresh = () => router.refresh();
  const close = () => setDialog(null);

  // Without a chosen group, wide windows show the first one and narrow windows show the list.
  const selection = useListSelection(local, groupsHref, 'group');
  const shown = selection.selected ?? local[0] ?? null;

  // Adds or removes a member and returns the outcome for the caller to show where the action started.
  async function changeMember(group: Group, intent: MembershipIntent, member: Member): Promise<Message> {
    const result = await postMembership(texts, group, intent, member);
    if (result.kind === 'error') return result;
    setLocal((current) => current.map((entry) => entry.id !== group.id ? entry : {
      ...entry,
      members: intent === 'add-member'
        ? [...entry.members.filter((existing) => existing.id !== member.id), member]
        : entry.members.filter((existing) => existing.id !== member.id),
    }));
    refresh();
    return result;
  }

  return (
    <div className="admin-column admin-column-fill">
      <AdminHeader view="permissions"
        action={<Button variant="primary" type="button" onClick={() => setDialog('create')}>{texts.create}</Button>} />
      {tabs}
      <div className="groups-workspace" data-view={selection.selected ? 'detail' : 'list'}>
        <div className="groups-sidebar">
          <ul className="list-rows group-list" aria-label={texts.list} ref={selection.listRef} tabIndex={0}>
            {local.map((group) => (
              <ListRow key={group.id} {...selection.rowLink(group.id)} current={group.id === shown?.id}
                title={<GroupTag color={group.color}>{group.name}</GroupTag>}
                meta={`${memberCount(group.members.length)}${group.role === 'custom' ? '' : ` · ${texts.defaultGroup}`}`} />
            ))}
          </ul>
        </div>
        {shown && (
          <GroupDetail key={shown.id} group={shown}
            headingRef={selection.headingRef} back={selection.back}
            onRename={() => setDialog('rename')} onDelete={() => setDialog('delete')}
            onManageMembers={() => setDialog('members')} onChangeMember={changeMember} />
        )}
      </div>
      <CreateGroupDialog open={dialog === 'create'} onClose={close} onChanged={refresh}
        onCreated={(id) => selection.select(id)} />
      <MembersDialog group={dialog === 'members' && shown ? shown : null} participants={participants}
        onClose={close} onChangeMember={changeMember} />
      <RenameGroupDialog group={dialog === 'rename' && shown ? toDialogGroup(shown) : null} onClose={close} onChanged={refresh} />
      <DeleteGroupDialog group={dialog === 'delete' && shown ? toDialogGroup(shown) : null} onClose={close} onChanged={refresh} />
    </div>
  );
}

const toDialogGroup = (group: Group) => ({
  id: group.id, name: group.name, memberCount: group.members.length, soleReaderOf: group.soleReaderOf,
  soleAudienceOf: group.soleAudienceOf,
});

function GroupDetail({ group, headingRef, back, onRename, onDelete, onManageMembers, onChangeMember }: {
  group: Group;
  headingRef: RefObject<HTMLHeadingElement | null>;
  back: { href: string; onClick: (event: MouseEvent<HTMLAnchorElement>) => void };
  onRename: () => void;
  onDelete: () => void;
  onManageMembers: () => void;
  onChangeMember: (group: Group, intent: MembershipIntent, member: Member) => Promise<Message>;
}) {
  const texts = useTexts().admin.groups;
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
      <a className="detail-back" {...back}>{texts.back}</a>
      <div className="group-detail-head">
        <div>
          <h3 id="group-detail-title" ref={headingRef} tabIndex={-1}>{group.name}</h3>
          {group.role !== 'custom' && <p>{texts.defaultGroup}</p>}
        </div>
        <div className="dialog-actions">
          {canRenameGroup(group.role) && <IconButton label={texts.rename(group.name)} onClick={onRename}><EditIcon /></IconButton>}
          {canDeleteGroup(group.role) && <IconButton variant="danger" label={texts.delete(group.name)} onClick={onDelete}><TrashIcon /></IconButton>}
        </div>
      </div>
      <GroupColorChoice group={group} />
      <div className="member-head">
        <h4>{texts.membersHeading(group.members.length)}</h4>
        <Button type="button" onClick={onManageMembers}>{texts.addMembers}</Button>
      </div>
      {group.members.length === 0 ? <EmptyState className="member-empty">{texts.noMembers}</EmptyState> : (
        <ul className="list-rows member-list" tabIndex={0} aria-label={texts.membersOf(group.name)}>
          {group.members.map((member) => (
            <li key={member.id} className="list-row">
              <Avatar id={member.id} size="sm">{`${member.firstName.charAt(0)}${member.lastName.charAt(0)}`.toUpperCase()}</Avatar>
              <span className="list-row-main">
                <span className="list-row-title">{member.nickname}</span>
                <span className="list-row-meta">{member.firstName} {member.lastName}</span>
              </span>
              {canRemoveMember(group.role, member) && (
                <IconButton disabled={busy} label={texts.removeMember(member.nickname, group.name)}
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

// A chosen colour is saved right away. The arrow keys choose one colour after the other, so the saves run in
// order and only the latest choice is sent.
function GroupColorChoice({ group }: { group: Group }) {
  const texts = useTexts().admin.groups;
  const router = useRouter();
  const [color, setColor] = useState(group.color);
  const [result, setResult] = useState<Message | null>(null);
  const saved = useRef(group.color);
  const latest = useRef(group.color);
  const queue = useRef(Promise.resolve());

  async function save(next: GroupColor) {
    if (latest.current !== next) return;
    const form = new FormData();
    form.set('intent', 'color');
    form.set('color', next);
    const { ok, data } = await postForm(`/admin/api/groups/${group.id}`, form);
    if (ok) {
      saved.current = next;
      setResult({ kind: 'ok', text: texts.colorSaved(group.name) });
      router.refresh();
    } else if (latest.current === next) {
      latest.current = saved.current;
      setColor(saved.current);
      setResult({ kind: 'error', text: data.error ?? texts.colorFailed });
    }
  }

  function choose(next: GroupColor) {
    latest.current = next;
    setColor(next);
    setResult(null);
    queue.current = queue.current.then(() => save(next));
  }

  return (
    <div className="group-color">
      <ColorSwatches name="group-color" value={color} onChange={choose} />
      {result && <Notice kind={result.kind === 'error' ? 'error' : 'success'}>{result.text}</Notice>}
    </div>
  );
}
