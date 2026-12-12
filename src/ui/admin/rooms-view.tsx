'use client';

import { lazyDialog } from '@/ui/components/lazy-dialog';
import { useFeatures } from '@/ui/features';
import { useRouter } from 'next/navigation';
import type { Language } from '@/domain/i18n/languages';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';
import { useState } from 'react';
import type { GroupColor } from '@/domain/group-colors';
import type { Texts } from '@/domain/i18n/texts';
import { roomAccessLabel } from '@/domain/room-grants';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Chips } from '@/ui/components/chip';
import { GroupChip, GroupTag } from '@/ui/components/group-chip';
import { DetailPanel } from '@/ui/components/detail-panel';
import { ListRow } from '@/ui/components/list-row';
import { Notice } from '@/ui/components/notice';
import { useListSelection } from '@/ui/components/use-list-selection';
import { ChatRoomsIcon, EditIcon, LockIcon, PermissionsIcon, TrashIcon } from '@/ui/icons';
import { AdminHeader } from './admin-header';

const CreateRoomDialog = lazyDialog(() => import('./room-dialogs').then((m) => m.CreateRoomDialog), (props) => props.open);
const DeleteRoomDialog = lazyDialog(() => import('./room-dialogs').then((m) => m.DeleteRoomDialog), (props) => props.room !== null);
const RenameRoomDialog = lazyDialog(() => import('./room-dialogs').then((m) => m.RenameRoomDialog), (props) => props.room !== null);
const RoomGrantsDialog = lazyDialog(() => import('./room-dialogs').then((m) => m.RoomGrantsDialog), (props) => props.room !== null);

export type Room = {
  id: string; name: string; isSystem: boolean; messageCount: number;
  grants: readonly { groupId: string; access: 'read' | 'write' }[];
};
export type RoomGroup = { id: string; name: string; color: GroupColor };

type OpenDialog = { kind: 'create' } | { kind: 'rename' | 'grants' | 'delete'; room: Room } | null;

// One entry per group with access, as "Orga: Schreiben".
function grantsOf(language: Language, room: Room, groups: readonly RoomGroup[]) {
  return groups.flatMap((group) => {
    const access = room.grants.find((grant) => grant.groupId === group.id)?.access;
    return access ? [{ id: group.id, color: group.color, text: `${group.name}: ${roomAccessLabel(language, access)}` }] : [];
  });
}

// Who has access without any single grant.
const withoutGrants = (texts: Texts['adminContent']['rooms'], room: Room) => room.isSystem ? texts.everyone : texts.adminsOnly;

// In the list the grants stand below the name of the room.
function GrantSummary({ room, groups }: { room: Room; groups: readonly RoomGroup[] }) {
  const language = useLanguage();
  const texts = useTexts().adminContent.rooms;
  const grants = room.isSystem ? [] : grantsOf(language, room, groups);
  if (grants.length === 0) return withoutGrants(texts, room);
  return <span className="chips">{grants.map((grant) => <GroupTag key={grant.id} color={grant.color}>{grant.text}</GroupTag>)}</span>;
}

function GrantValues({ item, groups }: { item: Room; groups: readonly RoomGroup[] }) {
  const language = useLanguage();
  const texts = useTexts().adminContent.rooms;
  const grants = item.isSystem ? [] : grantsOf(language, item, groups);
  if (grants.length === 0) return withoutGrants(texts, item);
  return <Chips label={texts.grantsOf(item.name)}>{grants.map((grant) => <GroupChip key={grant.id} color={grant.color}>{grant.text}</GroupChip>)}</Chips>;
}

export function RoomsView({ data }: { data: { rooms: readonly Room[]; groups: readonly RoomGroup[] } | null }) {
  const texts = useTexts().adminContent.rooms;
  const router = useRouter();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  // Switched off, the view only shows: the server refuses every change.
  const locked = !useFeatures().has('chat');
  const selection = useListSelection(data?.rooms ?? [], '/admin/chat-rooms');
  const selected = selection.selected;
  const refresh = () => router.refresh();
  const close = () => setDialog(null);
  // The dialog shows the room as it was last loaded; after a deletion it keeps the one it was opened with.
  const chosen = (kind: 'rename' | 'grants' | 'delete') => dialog?.kind === kind
    ? data?.rooms.find((room) => room.id === dialog.room.id) ?? dialog.room : null;

  return (
    <div className="admin-split" data-view={selected ? 'detail' : 'list'}>
      <div className="admin-column">
        <AdminHeader view="chat-rooms" count={data?.rooms.length}
          action={data && <Button variant="primary" type="button" disabled={locked} onClick={() => setDialog({ kind: 'create' })}>{texts.create}</Button>} />
        {data === null ? (
          <Notice kind="error">{texts.loadFailed}</Notice>
        ) : (
          <>
            <p className="admin-hint">{texts.hint}</p>
            <ul className="list-rows" aria-label={texts.listLabel} ref={selection.listRef} tabIndex={-1}>
              {data.rooms.map((room) => (
                <ListRow key={room.id} {...selection.rowLink(room.id)} current={room.id === selected?.id}
                  leading={<Avatar><ChatRoomsIcon /></Avatar>}
                  title={room.name}
                  meta={<GrantSummary room={room} groups={data.groups} />}
                  trailing={room.isSystem && <Badge>{texts.systemBadge}</Badge>} />
              ))}
            </ul>
          </>
        )}
      </div>
      {data && selected && (
        <DetailPanel key={selected.id} title={selected.name} headingRef={selection.headingRef}
          back={selection.back} onClose={selection.close}
          avatar={<Avatar size="lg"><ChatRoomsIcon /></Avatar>}
          properties={[
            { term: texts.messagesTerm, value: selected.messageCount },
            {
              term: texts.grantsTerm,
              value: <GrantValues item={selected} groups={data.groups} />,
            },
          ]}
          actions={!selected.isSystem && (
            <>
              <Button type="button" disabled={locked} onClick={() => setDialog({ kind: 'grants', room: selected })}><PermissionsIcon />{texts.changeGrants}</Button>
              <Button type="button" disabled={locked} onClick={() => setDialog({ kind: 'rename', room: selected })}><EditIcon />{texts.rename}</Button>
              <Button variant="danger" type="button" disabled={locked} onClick={() => {
                // The confirmation names the current number of messages.
                refresh();
                setDialog({ kind: 'delete', room: selected });
              }}><TrashIcon />{texts.delete}</Button>
            </>
          )}>
          {selected.isSystem && <p className="detail-hint detail-locked"><LockIcon /> {texts.systemLocked}</p>}
        </DetailPanel>
      )}
      <CreateRoomDialog open={dialog?.kind === 'create'} onClose={close} onChanged={refresh} />
      <RoomGrantsDialog room={chosen('grants')} groups={data?.groups ?? []} onClose={close} onChanged={refresh} />
      <RenameRoomDialog room={chosen('rename')} onClose={close} onChanged={refresh} />
      <DeleteRoomDialog room={chosen('delete')} onClose={close} onChanged={refresh} />
    </div>
  );
}
