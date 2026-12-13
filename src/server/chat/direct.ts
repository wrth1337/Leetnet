// Direct conversations from the view of one account. The partner's account id addresses them.
import 'server-only';
import type pg from 'pg';
import { partnerChatAccess } from '@/domain/chat-permissions';
import type { ChatPerson, SearchedPerson } from '@/domain/chat-targets';
import { initialsOf } from '@/domain/initials';
import { isEntityId } from '@/domain/entity-id';
import { getDatabasePool } from '../database';
import { isAdminAccountSql } from '../groups';

type Actor = Parameters<typeof partnerChatAccess>[0] & { id: string };
type Db = Pick<pg.Pool, 'query'>;
export type PersonRow = {
  id: string; nickname: string; firstName: string; lastName: string; active: boolean; isAdmin: boolean;
};

export const personColumns = `a.id::text AS id, a.nickname, a.first_name AS "firstName", a.last_name AS "lastName",
  a.status = 'active' AS active, ${isAdminAccountSql('a.id')} AS "isAdmin"`;

export const toPerson = ({ id, nickname, firstName, lastName, isAdmin }: PersonRow): ChatPerson =>
  ({ id, nickname, firstName, lastName, isAdmin, initials: initialsOf(firstName, lastName, nickname) });

export type DirectChat = {
  partner: ChatPerson;
  // null until the first message.
  conversationId: string | null;
  access: 'read' | 'write';
};

export async function findConversationId(db: Db, firstId: string, secondId: string): Promise<string | null> {
  const { rows: [conversation] } = await db.query<{ id: string }>(
    `SELECT id::text AS id FROM direct_conversations
     WHERE first_account_id = LEAST($1::bigint, $2::bigint) AND second_account_id = GREATEST($1::bigint, $2::bigint)`,
    [firstId, secondId],
  );
  return conversation?.id ?? null;
}

// 'self' for the own account; null for unknown accounts and deactivated ones without a conversation.
// With `lock` the partner cannot be deactivated or deleted until the caller's transaction ends.
export async function loadDirectChat(
  actor: Actor, accountId: string, db: Db = getDatabasePool(), lock = false,
): Promise<DirectChat | 'self' | null> {
  if (!isEntityId(accountId)) return null;
  if (accountId === actor.id) return 'self';
  // The partner and their conversation with the actor in one statement.
  const { rows: [partner] } = await db.query<PersonRow & { conversationId: string | null }>(
    `SELECT ${personColumns}, (
       SELECT c.id::text FROM direct_conversations c
       WHERE c.first_account_id = LEAST(a.id, $2::bigint) AND c.second_account_id = GREATEST(a.id, $2::bigint)
     ) AS "conversationId"
     FROM accounts a WHERE a.id = $1 ${lock ? 'FOR SHARE OF a' : ''}`, [accountId, actor.id],
  );
  if (!partner) return null;
  const { conversationId } = partner;
  const access = partnerChatAccess(actor, partner, conversationId !== null);
  return access === 'none' ? null : { partner: toPerson(partner), conversationId, access };
}

const byNickname = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

// Everyone a conversation can be started with, alphabetically by nickname.
export async function listChatPeople(actorId: string): Promise<SearchedPerson[]> {
  const { rows } = await getDatabasePool().query<PersonRow & { seat: string | null }>(
    `SELECT ${personColumns}, a.seat FROM accounts a WHERE a.status = 'active' AND a.id <> $1`, [actorId],
  );
  return rows.map((row) => ({ ...toPerson(row), seat: row.seat }))
    .sort((a, b) => byNickname.compare(a.nickname, b.nickname));
}
