'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { roomAccessLabel } from '@/domain/room-grants';
import { Button, IconButton } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';
import { EditIcon, LockIcon, PermissionsIcon, TrashIcon } from '@/ui/icons';
import { CreateRoomDialog, DeleteRoomDialog, RenameRoomDialog, RoomGrantsDialog } from './room-dialogs';

export type Room = {
  id: string; name: string; isSystem: boolean; messageCount: number;
  grants: readonly { groupId: string; access: 'read' | 'write' }[];
};
export type RoomGroup = { id: string; name: string };

type OpenDialog = { kind: 'create' } | { kind: 'rename' | 'grants' | 'delete'; room: Room } | null;

function grantSummary(room: Room, groups: readonly RoomGroup[]) {
  if (room.isSystem) return 'Alle Konten lesen und schreiben';
  const parts = groups.flatMap((group) => {
    const access = room.grants.find((grant) => grant.groupId === group.id)?.access;
    return access ? [`${group.name}: ${roomAccessLabel(access)}`] : [];
  });
  return parts.length > 0 ? parts.join(', ') : 'Nur Admins';
}

export function RoomsView({ data }: { data: { rooms: readonly Room[]; groups: readonly RoomGroup[] } | null }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const refresh = () => router.refresh();
  const close = () => setDialog(null);
  // The dialog shows the room as it was last loaded; after a deletion it keeps the one it was opened with.
  const chosen = (kind: 'rename' | 'grants' | 'delete') => dialog?.kind === kind
    ? data?.rooms.find((room) => room.id === dialog.room.id) ?? dialog.room : null;

  return (
    <section className="panel" aria-labelledby="admin-rooms-title">
      <div className="panel-heading">
        <h2 id="admin-rooms-title">Räume</h2>
      </div>
      <div className="panel-content">
        {data === null ? (
          <Notice kind="error">Die Räume konnten nicht geladen werden. Lade die Seite erneut.</Notice>
        ) : (
          <>
            <p>Admins dürfen in jedem Raum lesen, schreiben und moderieren.</p>
            <div className="admin-toolbar">
              <span className="admin-toolbar-spacer" />
              <Button type="button" onClick={() => setDialog({ kind: 'create' })}>Raum anlegen</Button>
            </div>
            <div className="table-scroll">
              <table className="data-table data-table-cards">
                <caption className="visually-hidden">Chaträume</caption>
                <thead>
                  <tr><th scope="col">Raum</th><th scope="col">Freigaben</th><th scope="col">Aktionen</th></tr>
                </thead>
                <tbody>
                  {data.rooms.map((room) => (
                    <tr key={room.id}>
                      <th scope="row">{room.name}</th>
                      <td data-label="Freigaben">{grantSummary(room, data.groups)}</td>
                      <td>
                        {room.isSystem ? <span className="room-locked"><LockIcon /> Systemraum, nicht änderbar</span> : (
                          <div className="row-actions">
                            <IconButton label={`Freigaben: ${room.name}`} onClick={() => setDialog({ kind: 'grants', room })}>
                              <PermissionsIcon />
                            </IconButton>
                            <IconButton label={`Umbenennen: ${room.name}`} onClick={() => setDialog({ kind: 'rename', room })}>
                              <EditIcon />
                            </IconButton>
                            <IconButton danger label={`Löschen: ${room.name}`} onClick={() => {
                              // The confirmation names the current number of messages.
                              refresh();
                              setDialog({ kind: 'delete', room });
                            }}>
                              <TrashIcon />
                            </IconButton>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      <CreateRoomDialog open={dialog?.kind === 'create'} onClose={close} onChanged={refresh} />
      <RoomGrantsDialog room={chosen('grants')} groups={data?.groups ?? []} onClose={close} onChanged={refresh} />
      <RenameRoomDialog room={chosen('rename')} onClose={close} onChanged={refresh} />
      <DeleteRoomDialog room={chosen('delete')} onClose={close} onChanged={refresh} />
    </section>
  );
}
