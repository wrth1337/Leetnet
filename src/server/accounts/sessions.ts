import 'server-only';
import type pg from 'pg';
import { createHash, randomBytes } from 'node:crypto';
import { getDatabasePool, utcTimestamp } from '../database';
import { selectGroupsWithGrants, type GroupWithGrants } from '../groups';
import { maximumPasswordLength } from '@/domain/credentials';
import type { Language } from '@/domain/i18n/languages';
import { resolveSkin, type SkinId } from '@/domain/skins';
import { endSession } from './connections';
import { checkPassword } from './password-check';

export const sessionCookieName = 'leetnet_session';
// Over HTTPS the cookie has a name of its own: browsers do not let plain HTTP replace a Secure cookie, so with one
// name nobody could sign in again after HTTPS is switched off. "__Host-" binds it to this host and to HTTPS.
export const secureSessionCookieName = `__Host-${sessionCookieName}`;
// Sliding expiry: a session ends this long after its last use. Uses renew it at most once per interval.
const sessionMaxAge = 24 * 60 * 60;
const sessionRenewInterval = 60 * 60;

export type SessionAccount = {
  id: string;
  nickname: string;
  firstName: string;
  lastName: string;
  skin: SkinId;
  // null: no choice of its own, the cookie and the browser decide.
  language: Language | null;
  notificationSound: boolean;
  // Whether others may see the account as online.
  showOnlineStatus: boolean;
  // Chats count only what arrived after this time as unread for the account.
  readBaselineAt: string;
  // `joinedAt`: since when the account is a member, which decides from when it reads a room.
  groups: (GroupWithGrants & { joinedAt: string })[];
};

// The session token of a request. Browsers send the HTTPS cookie over HTTPS only, where it comes first.
export function sessionToken(read: (name: string) => string | undefined): string | undefined {
  return read(secureSessionCookieName) ?? read(sessionCookieName);
}

// The session token from a raw Cookie header, for entries that run before Next.js.
export function readSessionCookie(header: string | undefined): string | undefined {
  const parts = header?.split(';').map((part) => part.trim()) ?? [];
  return sessionToken((name) => parts.find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1));
}

function hashToken(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}

export function readTokenHash(token: string | undefined): Buffer | null {
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? hashToken(token) : null;
}

// Unknown nicknames go through the same password derivation.
const dummyHash = `scrypt-v1$${'0'.repeat(32)}$${'0'.repeat(64)}`;

export type SignIn = 'invalid' | 'throttled' | 'busy' | { token: string; accountId: string };

export async function signIn(nickname: string, password: string, address: string): Promise<SignIn> {
  // No account has a longer password, and scrypt would still work through all of it.
  if (password.length > maximumPasswordLength) return 'invalid';
  const { rows: [account] } = await getDatabasePool().query<{ id: string; password_hash: string }>(
    "SELECT id, password_hash FROM accounts WHERE nickname = $1 AND status = 'active'",
    [nickname],
  );
  // The account's id, because PostgreSQL accepts many spellings of one nickname. Unknown names are limited
  // too, so that a block does not tell whether the account exists.
  const check = await checkPassword({
    address,
    accountKey: account ? account.id : `name:${nickname.slice(0, 64).toLowerCase()}`,
    password,
    storedHash: account?.password_hash ?? dummyHash,
  });
  if (check === 'throttled' || check === 'busy') return check;
  if (!account || check !== 'valid') return 'invalid';

  const token = randomBytes(32).toString('base64url');
  const { rowCount } = await getDatabasePool().query(
    `INSERT INTO sessions (token_hash, account_id, expires_at)
     SELECT $1, id, CURRENT_TIMESTAMP + make_interval(secs => $2)
     FROM accounts
     WHERE id = $3 AND nickname = $4 AND password_hash = $5 AND status = 'active'`,
    [hashToken(token), sessionMaxAge, account.id, nickname, account.password_hash],
  );
  return rowCount === 1 ? { token, accountId: account.id } : 'invalid';
}

// When a session `s` of the account `a` is still usable.
const usableSession = "s.expires_at > CURRENT_TIMESTAMP AND a.status = 'active'";

// The current groups and grants of the account `a`.
const accountGroups = `
  to_json(ARRAY(
    SELECT member_group
    FROM (
      ${selectGroupsWithGrants(`, ${utcTimestamp('m.joined_at')} AS "joinedAt"`)}
      JOIN group_memberships m ON m.group_id = g.id
      WHERE m.account_id = a.id ORDER BY g.name, g.id
    ) AS member_group
  )) AS groups`;

export async function readSession(token: string | undefined): Promise<SessionAccount | null> {
  const tokenHash = readTokenHash(token);
  if (!tokenHash) return null;

  const { rows: [row] } = await getDatabasePool().query<Omit<SessionAccount, 'skin'> & { skin: string | null; renewDue: boolean }>(
    `SELECT s.expires_at < CURRENT_TIMESTAMP + make_interval(secs => $2) AS "renewDue",
            a.id, a.nickname, a.first_name AS "firstName", a.last_name AS "lastName", a.skin, a.language,
            a.notification_sound AS "notificationSound", a.show_online_status AS "showOnlineStatus",
            ${utcTimestamp('a.read_baseline_at')} AS "readBaselineAt",
            ${accountGroups}
     FROM sessions s JOIN accounts a ON a.id = s.account_id
     WHERE s.token_hash = $1 AND ${usableSession}`,
    [tokenHash, sessionMaxAge - sessionRenewInterval],
  );
  if (!row) return null;
  const { renewDue, ...account } = row;
  if (renewDue) {
    // A session that expired or was revoked in the meantime stays gone.
    await getDatabasePool().query(
      `UPDATE sessions SET expires_at = CURRENT_TIMESTAMP + make_interval(secs => $2)
       WHERE token_hash = $1 AND expires_at > CURRENT_TIMESTAMP`,
      [tokenHash, sessionMaxAge],
    );
  }
  return { ...account, skin: resolveSkin(account.skin) };
}

// The accounts behind many sessions in one query, keyed by token; a token without a usable session is missing.
// Never renews: updating open connections is not the account using the app.
export async function readSessionAccounts(tokens: readonly string[]) {
  const tokensByHash = new Map(tokens.flatMap((token) => {
    const hash = readTokenHash(token);
    return hash ? [[hash.toString('hex'), token] as const] : [];
  }));
  const { rows } = await getDatabasePool().query<Pick<SessionAccount, 'id' | 'groups'> & { tokenHash: Buffer }>(
    `SELECT s.token_hash AS "tokenHash", a.id, ${accountGroups}
     FROM sessions s JOIN accounts a ON a.id = s.account_id
     WHERE s.token_hash = ANY($1::bytea[]) AND ${usableSession}`,
    [[...tokensByHash.keys()].map((hash) => Buffer.from(hash, 'hex'))],
  );
  return new Map(rows.map(({ tokenHash, ...account }) => [tokensByHash.get(tokenHash.toString('hex'))!, account]));
}

// The current groups of accounts without a session, for work that runs on their behalf in the background, such as
// ending uploads the account may no longer finish. Accounts that are gone are missing.
// `db` lets a use case read them inside its own transaction.
export async function readAccountGroups(ids: readonly string[], db: Pick<pg.Pool, 'query'> = getDatabasePool()) {
  const { rows } = await db.query<Pick<SessionAccount, 'id' | 'groups'> & { active: boolean }>(
    `SELECT a.id::text AS id, a.status = 'active' AS active, ${accountGroups} FROM accounts a WHERE a.id = ANY($1::bigint[])`,
    [ids],
  );
  return new Map(rows.map((account) => [account.id, account]));
}

// Removes expired sessions and ends the connections that were opened with them.
export async function sweepExpiredSessions(): Promise<void> {
  const { rows } = await getDatabasePool().query<{ token_hash: Buffer }>(
    'DELETE FROM sessions WHERE expires_at <= CURRENT_TIMESTAMP RETURNING token_hash',
  );
  for (const row of rows) endSession(row.token_hash);
}

export async function revokeSession(token: string | undefined): Promise<void> {
  const tokenHash = readTokenHash(token);
  if (!tokenHash) return;
  await getDatabasePool().query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
  endSession(tokenHash);
}
