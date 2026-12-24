import 'server-only';
import type { PoolClient } from 'pg';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { generateDefaultNickname } from '@/domain/default-nickname';
import { normalizePersonName } from '@/domain/participant-name';
import { isProtectedParticipant } from '@/domain/participant-protection';
import { generateDefaultPassword } from './accounts/default-password';
import { isBuiltInAdmin } from './accounts/settings';
import { hashPassword } from './accounts/password';
import { getDatabasePool, inTransaction } from './database';
import { isAdminGroupSql } from './groups';
import { endAccount } from './accounts/connections';
import { lockNicknames } from './accounts/nicknames';

export type CreatedParticipant = { nickname: string; password: string };

const maximumAttempts = 10;

type Admin = Parameters<typeof canPerformGlobalAction>[0];

async function isProtectedAccount(account: Admin & { id: string }, id: string): Promise<boolean> {
  return isProtectedParticipant({ id, isBuiltInAdmin: await isBuiltInAdmin(id) }, String(account.id));
}

// Every new account joins the group of the participants. Returns the new id.
export async function insertParticipant(
  client: PoolClient,
  account: { nickname: string; firstName: string; lastName: string; passwordHash: string; seat: string | null },
): Promise<string> {
  const { rows: [created] } = await client.query<{ id: string }>(
    `INSERT INTO accounts (nickname, first_name, last_name, password_hash, seat)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [account.nickname, account.firstName, account.lastName, account.passwordHash, account.seat],
  );
  const { rowCount } = await client.query(
    `INSERT INTO group_memberships (account_id, group_id)
     SELECT $1, participant_group_id FROM installation WHERE singleton = true`,
    [created!.id],
  );
  if (rowCount !== 1) throw new Error('Installation has not been initialized.');
  return created!.id;
}

export async function createParticipant(
  account: Admin,
  firstNameInput: unknown,
  lastNameInput: unknown,
): Promise<'forbidden' | 'invalid' | CreatedParticipant> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const firstName = normalizePersonName(firstNameInput);
  const lastName = normalizePersonName(lastNameInput);
  if (firstName === null || lastName === null) return 'invalid';

  const password = generateDefaultPassword();
  const passwordHash = await hashPassword(password);

  // Two concurrent requests may pick the same free nickname; the UNIQUE constraint decides
  // and the loser retries with the next free one.
  for (let attempt = 0; attempt < maximumAttempts; attempt += 1) {
    try {
      return await inTransaction(async (client) => {
        await lockNicknames(client);
        const { rows: nicknames } = await client.query<{ nickname: string }>('SELECT nickname FROM accounts');
        const nickname = generateDefaultNickname(firstName, lastName, nicknames.map((row) => row.nickname));
        await insertParticipant(client, { nickname, firstName, lastName, passwordHash, seat: null });
        return { nickname, password };
      });
    } catch (error) {
      if ((error as { code?: string }).code !== '23505') throw error;
    }
  }
  throw new Error('Could not find a free nickname.');
}

export type ParticipantRow = {
  id: string;
  nickname: string;
  firstName: string;
  lastName: string;
  seat: string | null;
  status: 'active' | 'disabled';
  isAdmin: boolean;
  isBuiltInAdmin: boolean;
  groupIds: string[];
};

export async function listParticipants(): Promise<ParticipantRow[]> {
  const { rows } = await getDatabasePool().query<ParticipantRow>(
    `SELECT a.id::text, a.nickname, a.first_name AS "firstName", a.last_name AS "lastName", a.seat, a.status,
            EXISTS (SELECT 1 FROM group_memberships m WHERE m.account_id = a.id AND ${isAdminGroupSql('m.group_id')}) AS "isAdmin",
            EXISTS (SELECT 1 FROM installation i WHERE i.initial_admin_id = a.id) AS "isBuiltInAdmin",
            ARRAY(SELECT m.group_id::text FROM group_memberships m WHERE m.account_id = a.id) AS "groupIds"
     FROM accounts a ORDER BY a.status, lower(a.first_name), lower(a.last_name), a.id`,
  );
  return rows;
}

export async function updateParticipantNames(
  account: Admin,
  id: string,
  firstNameInput: unknown,
  lastNameInput: unknown,
): Promise<'forbidden' | 'invalid' | 'not-found' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const firstName = normalizePersonName(firstNameInput);
  const lastName = normalizePersonName(lastNameInput);
  if (firstName === null || lastName === null) return 'invalid';
  const { rowCount } = await getDatabasePool().query(
    `UPDATE accounts SET first_name = $2, last_name = $3 WHERE id = $1`,
    [id, firstName, lastName],
  );
  return rowCount === 1 ? 'saved' : 'not-found';
}

export async function resetParticipantPassword(
  account: Admin & { id: string },
  id: string,
): Promise<'forbidden' | 'not-found' | 'protected' | { password: string }> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  // Own password: "My account" changes it and keeps the current session.
  if (id === String(account.id)) return 'protected';
  const password = generateDefaultPassword();
  const passwordHash = await hashPassword(password);
  const result = await inTransaction(async (client) => {
    const { rowCount } = await client.query(
      `UPDATE accounts SET password_hash = $2 WHERE id = $1 AND status = 'active'`,
      [id, passwordHash],
    );
    if (rowCount !== 1) return 'not-found' as const;
    // The old password may be known to someone else, so existing sessions and their connections end with it.
    await client.query('DELETE FROM sessions WHERE account_id = $1', [id]);
    return { password };
  });
  if (result !== 'not-found') endAccount(id);
  return result;
}

export async function disableParticipant(
  account: Admin & { id: string },
  id: string,
): Promise<'forbidden' | 'not-found' | 'protected' | 'disabled'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  if (await isProtectedAccount(account, id)) return 'protected';
  const result = await inTransaction(async (client) => {
    const { rowCount } = await client.query(`UPDATE accounts SET status = 'disabled' WHERE id = $1`, [id]);
    if (rowCount !== 1) return 'not-found' as const;
    await client.query('DELETE FROM sessions WHERE account_id = $1', [id]);
    return 'disabled' as const;
  });
  if (result === 'disabled') endAccount(id);
  return result;
}

export async function enableParticipant(
  account: Admin,
  id: string,
): Promise<'forbidden' | 'not-found' | 'enabled'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const { rowCount } = await getDatabasePool().query(
    `UPDATE accounts SET status = 'active' WHERE id = $1 AND status = 'disabled'`,
    [id],
  );
  return rowCount === 1 ? 'enabled' : 'not-found';
}

// Only accounts without own content can be deleted. Foreign keys (pages, announcements, comments, chat messages,
// direct conversations, uploaded files and page images) decide this inside the transaction, so a concurrent publish cannot slip
// through. Chat favorites, read states, read announcement marks, mentions and reactions of the account and open upload sessions go with the account.
export async function deleteParticipant(
  account: Admin & { id: string },
  id: string,
): Promise<'forbidden' | 'not-found' | 'protected' | 'has-content' | 'deleted'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  if (await isProtectedAccount(account, id)) return 'protected';
  try {
    const result = await inTransaction(async (client) => {
      await client.query('DELETE FROM sessions WHERE account_id = $1', [id]);
      await client.query('DELETE FROM group_memberships WHERE account_id = $1', [id]);
      const { rowCount } = await client.query('DELETE FROM accounts WHERE id = $1', [id]);
      return rowCount === 1 ? 'deleted' as const : 'not-found' as const;
    });
    if (result === 'deleted') endAccount(id);
    return result;
  } catch (error) {
    if ((error as { code?: string }).code === '23503') return 'has-content';
    throw error;
  }
}
