// The people a message in a room may mention: active accounts, other than the asker, that may read the room.
import 'server-only';
import { canAccessChat } from '@/domain/chat-permissions';
import type { ChatPerson } from '@/domain/chat-targets';
import { isEntityId } from '@/domain/entity-id';
import type { MentionCandidate } from '@/domain/mentions';
import { getDatabasePool, utcTimestamp } from '../database';
import { isAdminGroupSql } from '../groups';
import { loadChatTarget } from './access';
import { personColumns, toPerson, type PersonRow } from './direct';

type Actor = NonNullable<Parameters<typeof canAccessChat>[0]> & { id: string };
type Row = PersonRow & { groups: MentionCandidate['groups'] };

const byNickname = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

// 'not-found' for unknown rooms and those the asker may not read.
export async function listMentionablePeople(actor: Actor, roomId: string): Promise<ChatPerson[] | 'not-found'> {
  if (!isEntityId(roomId)) return 'not-found';
  const room = await loadChatTarget({ kind: 'room', id: roomId });
  if (room?.kind !== 'room' || !canAccessChat(actor, room, 'read')) return 'not-found';
  const { rows } = await getDatabasePool().query<Row>(
    `SELECT ${personColumns},
            COALESCE(json_agg(json_build_object('id', m.group_id::text, 'isAdminGroup', ${isAdminGroupSql('m.group_id')},
              'joinedAt', ${utcTimestamp('m.joined_at')})) FILTER (WHERE m.group_id IS NOT NULL), '[]') AS groups
     FROM accounts a LEFT JOIN group_memberships m ON m.account_id = a.id
     WHERE a.status = 'active' AND a.id <> $1 GROUP BY a.id`,
    [actor.id],
  );
  return rows.filter((row) => canAccessChat({ id: row.id, active: row.active, groups: row.groups }, room, 'read'))
    .map(toPerson)
    .sort((a, b) => byNickname.compare(a.nickname, b.nickname));
}
