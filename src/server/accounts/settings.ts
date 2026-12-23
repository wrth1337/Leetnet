import 'server-only';
import type { PoolClient } from 'pg';
import { isLanguage, type Language } from '@/domain/i18n/languages';
import { isSkinId, type SkinId } from '@/domain/skins';
import { isAcceptablePassword, maximumPasswordLength, normalizeNickname } from '@/domain/credentials';
import { nicknameConflict } from '@/domain/names';
import { getDatabasePool, inTransaction } from '../database';
import { hashPassword } from './password';
import { checkPassword } from './password-check';
import { endOtherSessions } from './connections';
import { lockNicknames } from './nicknames';
import { presence } from '../realtime/presence';
import { readTokenHash } from './sessions';

// The account created at installation keeps the nickname "Admin", its admin status and its active state for good.
// This is the only place that identifies it.
export async function isBuiltInAdmin(accountId: string, client: Pick<PoolClient, 'query'> = getDatabasePool()): Promise<boolean> {
  const { rowCount } = await client.query(
    'SELECT 1 FROM installation WHERE initial_admin_id = $1',
    [accountId],
  );
  return rowCount === 1;
}

export async function changeNickname(
  accountId: string,
  nicknameInput: unknown,
): Promise<'invalid' | 'taken' | 'confusable' | 'locked' | { nickname: string }> {
  if (await isBuiltInAdmin(accountId)) return 'locked';
  const nickname = normalizeNickname(nicknameInput);
  if (nickname === null) return 'invalid';
  try {
    return await inTransaction(async (client) => {
      await lockNicknames(client);
      const { rows } = await client.query<{ nickname: string; own: boolean }>(
        'SELECT nickname, id = $1 AS own FROM accounts',
        [accountId],
      );
      // A name from before the rules may be saved again unchanged.
      if (!rows.some((row) => row.own && row.nickname === nickname)) {
        const conflict = nicknameConflict(nickname, rows.filter((row) => !row.own).map((row) => row.nickname));
        if (conflict !== null) return conflict;
      }
      // Sessions and memberships follow the account id.
      const { rowCount } = await client.query(
        "UPDATE accounts SET nickname = $2 WHERE id = $1 AND status = 'active'",
        [accountId, nickname],
      );
      return rowCount === 1 ? { nickname } : 'invalid' as const;
    });
  } catch (error) {
    if ((error as { code?: string }).code === '23505') return 'taken';
    throw error;
  }
}

export async function changeSkin(accountId: string, skinInput: unknown): Promise<'invalid' | { skin: SkinId }> {
  if (!isSkinId(skinInput)) return 'invalid';
  const { rowCount } = await getDatabasePool().query(
    "UPDATE accounts SET skin = $2 WHERE id = $1 AND status = 'active'",
    [accountId, skinInput],
  );
  return rowCount === 1 ? { skin: skinInput } : 'invalid';
}

export async function changeLanguage(accountId: string, languageInput: unknown): Promise<'invalid' | { language: Language }> {
  if (!isLanguage(languageInput)) return 'invalid';
  const { rowCount } = await getDatabasePool().query(
    "UPDATE accounts SET language = $2 WHERE id = $1 AND status = 'active'",
    [accountId, languageInput],
  );
  return rowCount === 1 ? { language: languageInput } : 'invalid';
}

// At sign-in an account without a choice takes over the one made on the sign-in page. Returns the language the
// account has afterwards, or null if it still has none.
export async function adoptLanguageAtSignIn(accountId: string, chosen: unknown): Promise<Language | null> {
  // One statement: a choice saved in the meantime is not overwritten.
  const { rows: [account] } = await getDatabasePool().query<{ language: Language | null }>(
    'UPDATE accounts SET language = COALESCE(language, $2) WHERE id = $1 RETURNING language',
    [accountId, isLanguage(chosen) ? chosen : null],
  );
  return account?.language ?? null;
}

// The choice of the account counts on all its devices; they learn it when they load their notifications.
export async function changeNotificationSound(accountId: string, soundInput: unknown): Promise<'invalid' | { sound: boolean }> {
  if (soundInput !== 'on' && soundInput !== 'off') return 'invalid';
  const sound = soundInput === 'on';
  const { rowCount } = await getDatabasePool().query(
    "UPDATE accounts SET notification_sound = $2 WHERE id = $1 AND status = 'active'",
    [accountId, sound],
  );
  return rowCount === 1 ? { sound } : 'invalid';
}

// Whether others may see the account as online. Open connections follow at once; the other devices of the account
// learn it when they load the page.
export async function changeShowOnlineStatus(accountId: string, statusInput: unknown): Promise<'invalid' | { show: boolean }> {
  if (statusInput !== 'on' && statusInput !== 'off') return 'invalid';
  const show = statusInput === 'on';
  const { rowCount } = await getDatabasePool().query(
    "UPDATE accounts SET show_online_status = $2 WHERE id = $1 AND status = 'active'",
    [accountId, show],
  );
  if (rowCount !== 1) return 'invalid';
  presence().setVisible(accountId, show);
  return { show };
}

export async function changePassword(
  accountId: string,
  sessionToken: string | undefined,
  currentPassword: unknown,
  newPassword: unknown,
  address: string,
): Promise<'invalid' | 'wrong-password' | 'throttled' | 'busy' | 'changed'> {
  if (typeof currentPassword !== 'string' || !isAcceptablePassword(newPassword)) return 'invalid';
  const keepHash = readTokenHash(sessionToken);
  if (!keepHash) return 'invalid';
  // No account has a longer password, and scrypt would still work through all of it.
  if (currentPassword.length > maximumPasswordLength) return 'wrong-password';

  const { rows: [account] } = await getDatabasePool().query<{ password_hash: string }>(
    "SELECT password_hash FROM accounts WHERE id = $1 AND status = 'active'",
    [accountId],
  );
  if (!account) return 'wrong-password';
  // The same counters as the login: a session must not allow more guesses than the sign-in page does.
  const check = await checkPassword({ address, accountKey: accountId, password: currentPassword, storedHash: account.password_hash });
  if (check !== 'valid') return check === 'invalid' ? 'wrong-password' : check;

  const newHash = await hashPassword(newPassword);
  const changed = await inTransaction(async (client) => {
    // Matching the old hash makes a concurrent change lose instead of overwriting silently.
    const { rowCount } = await client.query(
      'UPDATE accounts SET password_hash = $2 WHERE id = $1 AND password_hash = $3',
      [accountId, newHash, account.password_hash],
    );
    if (rowCount !== 1) return false;
    // Other sessions may belong to someone who knew the old password; this one stays signed in.
    await client.query('DELETE FROM sessions WHERE account_id = $1 AND token_hash <> $2', [accountId, keepHash]);
    return true;
  });
  if (!changed) return 'wrong-password';
  endOtherSessions(accountId, keepHash);
  return 'changed';
}
