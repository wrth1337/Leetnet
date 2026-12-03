// The favorite chats of one account. Only a chat the account can read can be marked or unmarked.
import 'server-only';
import { canAccessChat } from '@/domain/chat-permissions';
import type { ChatTargetRef } from '@/domain/chat-targets';
import { isEntityId } from '@/domain/entity-id';
import { inTransaction } from '../database';
import { publishToAccount } from '../realtime/hub';
import { loadChatTarget } from './access';
import { loadDirectChat } from './direct';

type Actor = NonNullable<Parameters<typeof canAccessChat>[0]> & { id: string };

// 'not-found' for unknown and unreadable rooms and for conversations that do not exist (yet).
// Repeating a choice changes nothing.
export async function setFavorite(actor: Actor, target: ChatTargetRef, favorite: boolean): Promise<'not-found' | 'saved'> {
  const result = await inTransaction(async (client) => {
    let column: 'room_id' | 'conversation_id';
    let id: string;
    if (target.kind === 'room') {
      if (!isEntityId(target.id)) return 'not-found';
      // The shared lock makes a concurrent deletion of the room wait until the commit.
      await client.query('SELECT 1 FROM chat_rooms WHERE id = $1 FOR SHARE', [target.id]);
      const room = await loadChatTarget({ kind: 'room', id: target.id }, client);
      if (!room || !canAccessChat(actor, room, 'read')) return 'not-found';
      [column, id] = ['room_id', target.id];
    } else {
      // Loads only the conversation the actor takes part in, so no other one can be named.
      const direct = await loadDirectChat(actor, target.accountId, client);
      if (!direct || direct === 'self' || direct.conversationId === null) return 'not-found';
      [column, id] = ['conversation_id', direct.conversationId];
    }
    await client.query(
      favorite
        ? `INSERT INTO chat_favorites (account_id, ${column}) VALUES ($1, $2) ON CONFLICT (account_id, ${column}) DO NOTHING`
        : `DELETE FROM chat_favorites WHERE account_id = $1 AND ${column} = $2`,
      [actor.id, id],
    );
    return 'saved';
  });
  // The other windows and devices of this account load their list again.
  if (result === 'saved') publishToAccount(actor.id, 'chat:favorites', {});
  return result;
}
