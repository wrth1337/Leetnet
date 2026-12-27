// The only place of the server that writes the log of administrative actions. Every such action calls it in its own
// transaction, so an action and its entry are stored together or not at all. The scripts for backup and restore
// (release/leetnet, compose.yaml) write their entries themselves.
import 'server-only';
import type { PoolClient } from 'pg';
import { describeAdminEvent, type AdminEvent } from '@/domain/admin-events';

// Call it once the change was made; a repetition that changes nothing gets no entry.
export async function recordAdminEvent(client: PoolClient, actor: { id: string | number }, event: AdminEvent): Promise<void> {
  const { targetKind, summary, details } = describeAdminEvent(event);
  // The lock waits for a deletion of the actor and then finds no account, instead of violating the foreign key.
  const { rowCount } = await client.query(
    `INSERT INTO admin_events (actor_id, actor_name, action, target_kind, target_id, target_name, summary, details)
     SELECT a.id, a.nickname, $2, $3, $4, $5, $6, $7 FROM accounts a WHERE a.id = $1 FOR KEY SHARE`,
    [actor.id, event.action, targetKind, event.target?.id ?? null, event.target?.name ?? null, summary, JSON.stringify(details)],
  );
  if (rowCount !== 1) throw new Error('The account that made this change no longer exists.');
}

// An account that is about to be deleted stays in the log under its last nickname. Call it with the account locked.
// The summaries keep the nickname of their time, together with the id.
export async function keepDeletedAccountName(client: PoolClient, account: { id: string; nickname: string }): Promise<void> {
  await client.query('UPDATE admin_events SET actor_name = $2 WHERE actor_id = $1', [account.id, account.nickname]);
  await client.query(
    `UPDATE admin_events SET target_name = $2 WHERE target_kind = 'account' AND target_id = $1`, [account.id, account.nickname],
  );
}
