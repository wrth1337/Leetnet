// Managing chat rooms and their group grants. After a change every open chat loads its list again.
import 'server-only';
import type { PoolClient } from 'pg';
import { hasSwitchableGrants } from '@/domain/group-protection';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { isRoomAccess, type RoomAccess } from '@/domain/room-grants';
import type { Language } from '@/domain/i18n/languages';
import { isReservedRoomName, normalizeRoomName, roomLabel } from '@/domain/room-name';
import { isEntityId } from '@/domain/entity-id';
import { recordAdminEvent } from '../admin-events';
import { getDatabasePool, inTransaction } from '../database';
import { isAdminGroupSql } from '../groups';
import { publishToAll } from '../realtime/hub';
import { refreshRoomChannels } from '../realtime/refresh';

type Admin = Parameters<typeof canPerformGlobalAction>[0] & { id: string };

export type ManagedRoom = {
  id: string;
  name: string;
  isSystem: boolean;
  messageCount: number;
  // Groups without a grant have no access.
  grants: { groupId: string; access: Exclude<RoomAccess, 'none'> }[];
};

// The system room first, then by name; the system room under the name of the language.
export async function listManagedRooms(language: Language): Promise<ManagedRoom[]> {
  const { rows } = await getDatabasePool().query<ManagedRoom>(
    `SELECT r.id::text AS id, r.name, r.is_system AS "isSystem",
            (SELECT count(*)::int FROM chat_messages m WHERE m.room_id = r.id) AS "messageCount",
            COALESCE((
              SELECT json_agg(json_build_object('groupId', g.group_id::text, 'access', g.access))
              FROM chat_room_grants g WHERE g.room_id = r.id
            ), '[]') AS grants
     FROM chat_rooms r ORDER BY r.is_system DESC, lower(r.name), r.id`,
  );
  return rows.map((room) => ({ ...room, name: roomLabel(language, room) }));
}

// Open connections first follow the new permissions, then every client reloads its chat list.
async function roomsChanged() {
  await refreshRoomChannels('all');
  publishToAll('chat:rooms', {});
}

// The unique index on lower(name) decides concurrent and case-insensitive clashes.
const isDuplicate = (error: unknown) => (error as { code?: string }).code === '23505';

export async function createRoom(
  account: Admin, nameInput: unknown,
): Promise<'forbidden' | 'invalid' | 'reserved' | 'duplicate' | { id: string }> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const name = normalizeRoomName(nameInput);
  if (name === null) return 'invalid';
  if (isReservedRoomName(name)) return 'reserved';
  try {
    const id = await inTransaction(async (client) => {
      const { rows: [created] } = await client.query<{ id: string }>(
        'INSERT INTO chat_rooms (name) VALUES ($1) RETURNING id::text AS id', [name],
      );
      await recordAdminEvent(client, account, { action: 'room.created', target: { id: created!.id, name } });
      return created!.id;
    });
    await roomsChanged();
    return { id };
  } catch (error) {
    if (isDuplicate(error)) return 'duplicate';
    throw error;
  }
}

// Locks the room, so changes to it run one after the other and wait for messages and favorites being saved.
type LockedRoom = { id: string; name: string; isSystem: boolean };

async function lockRoom(client: PoolClient, roomId: string) {
  if (!isEntityId(roomId)) return null;
  const { rows: [room] } = await client.query<LockedRoom>(
    'SELECT id::text AS id, name, is_system AS "isSystem" FROM chat_rooms WHERE id = $1 FOR UPDATE', [roomId],
  );
  return room ?? null;
}

// Runs one change of a room that is not the system room, which is fixed.
async function changeRoom<Result>(roomId: string, change: (client: PoolClient, room: LockedRoom) => Promise<Result>) {
  const result = await inTransaction(async (client) => {
    const room = await lockRoom(client, roomId);
    if (!room) return 'not-found' as const;
    if (room.isSystem) return 'system-room' as const;
    return change(client, room);
  });
  if (result !== 'not-found' && result !== 'system-room' && result !== 'admin-group') await roomsChanged();
  return result;
}

export async function renameRoom(
  account: Admin, roomId: string, nameInput: unknown,
): Promise<'forbidden' | 'invalid' | 'reserved' | 'not-found' | 'system-room' | 'duplicate' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const name = normalizeRoomName(nameInput);
  if (name === null) return 'invalid';
  if (isReservedRoomName(name)) return 'reserved';
  try {
    return await changeRoom(roomId, async (client, room) => {
      if (room.name === name) return 'saved' as const;
      await client.query('UPDATE chat_rooms SET name = $2 WHERE id = $1', [roomId, name]);
      await recordAdminEvent(client, account, { action: 'room.renamed', target: { id: roomId, name }, details: { from: room.name, to: name } });
      return 'saved' as const;
    });
  } catch (error) {
    if (isDuplicate(error)) return 'duplicate';
    throw error;
  }
}

export async function setRoomGrant(
  account: Admin, roomId: string, groupId: unknown, access: unknown,
): Promise<'forbidden' | 'invalid' | 'not-found' | 'system-room' | 'admin-group' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  if (typeof groupId !== 'string' || !isEntityId(groupId) || !isRoomAccess(access)) return 'invalid';
  return changeRoom(roomId, async (client, room) => {
    const { rows: [group] } = await client.query<{ name: string; isAdminGroup: boolean }>(
      `SELECT g.name, ${isAdminGroupSql('g.id')} AS "isAdminGroup" FROM groups g WHERE g.id = $1 FOR SHARE`, [groupId],
    );
    if (!group) return 'not-found' as const;
    // Admins have every right in every room; single grants would suggest otherwise.
    if (!hasSwitchableGrants(group.isAdminGroup ? 'admin' : 'custom')) return 'admin-group' as const;
    const { rowCount } = access === 'none'
      ? await client.query('DELETE FROM chat_room_grants WHERE room_id = $1 AND group_id = $2', [roomId, groupId])
      : await client.query(
        `INSERT INTO chat_room_grants (room_id, group_id, access) VALUES ($1, $2, $3)
         ON CONFLICT (room_id, group_id) DO UPDATE SET access = EXCLUDED.access
         WHERE chat_room_grants.access <> EXCLUDED.access`,
        [roomId, groupId, access],
      );
    if (rowCount) {
      await recordAdminEvent(client, account, {
        action: 'room.access-changed', target: room, details: { group: { id: groupId, name: group.name }, access },
      });
    }
    return 'saved' as const;
  });
}

// Grants, favorites and messages go with the room by cascade, in the same transaction.
export async function deleteRoom(
  account: Admin, roomId: string,
): Promise<'forbidden' | 'not-found' | 'system-room' | { removedMessages: number }> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  return changeRoom(roomId, async (client, room) => {
    const { rows: [messages] } = await client.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM chat_messages WHERE room_id = $1', [roomId],
    );
    await client.query('DELETE FROM chat_rooms WHERE id = $1', [roomId]);
    await recordAdminEvent(client, account, { action: 'room.deleted', target: room, details: { messages: messages!.count } });
    return { removedMessages: messages!.count };
  });
}
