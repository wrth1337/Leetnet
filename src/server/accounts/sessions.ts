import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { getDatabasePool } from '../database';
import { selectGroupsWithGrants, type GroupWithGrants } from '../groups';
import { verifyPassword } from './password';

export const sessionCookieName = 'lantern_session';
export const sessionMaxAge = 24 * 60 * 60;

type SessionAccount = {
  id: string;
  nickname: string;
  firstName: string;
  lastName: string;
  isAdmin: boolean;
  groups: GroupWithGrants[];
};

function hashToken(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}

function readTokenHash(token: string | undefined): Buffer | null {
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? hashToken(token) : null;
}

// Unknown nicknames go through the same password derivation.
const dummyHash = `scrypt-v1$${'0'.repeat(32)}$${'0'.repeat(64)}`;

export async function signIn(nickname: string, password: string): Promise<string | null> {
  const { rows: [account] } = await getDatabasePool().query<{ id: string; password_hash: string }>(
    "SELECT id, password_hash FROM accounts WHERE nickname = $1 AND status = 'active'",
    [nickname],
  );
  const validPassword = await verifyPassword(password, account?.password_hash ?? dummyHash);
  if (!account || !validPassword) return null;

  const token = randomBytes(32).toString('base64url');
  const { rowCount } = await getDatabasePool().query(
    `INSERT INTO sessions (token_hash, account_id, expires_at)
     SELECT $1, id, CURRENT_TIMESTAMP + make_interval(secs => $2)
     FROM accounts
     WHERE id = $3 AND nickname = $4 AND password_hash = $5 AND status = 'active'`,
    [hashToken(token), sessionMaxAge, account.id, nickname, account.password_hash],
  );
  return rowCount === 1 ? token : null;
}

export async function readSession(token: string | undefined): Promise<SessionAccount | null> {
  const tokenHash = readTokenHash(token);
  if (!tokenHash) return null;

  const { rows: [account] } = await getDatabasePool().query<SessionAccount>(
    `SELECT a.id, a.nickname, a.first_name AS "firstName", a.last_name AS "lastName", a.is_admin AS "isAdmin",
            to_json(ARRAY(
              SELECT member_group
              FROM (
                ${selectGroupsWithGrants}
                JOIN group_memberships m ON m.group_id = g.id
                WHERE m.account_id = a.id ORDER BY g.name, g.id
              ) AS member_group
            )) AS groups
     FROM sessions s JOIN accounts a ON a.id = s.account_id
     WHERE s.token_hash = $1 AND s.expires_at > CURRENT_TIMESTAMP AND a.status = 'active'`,
    [tokenHash],
  );
  return account ?? null;
}

export async function revokeSession(token: string | undefined): Promise<void> {
  const tokenHash = readTokenHash(token);
  if (tokenHash) await getDatabasePool().query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
}
