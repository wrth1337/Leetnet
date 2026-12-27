import 'server-only';
import type { Pool } from 'pg';
import { normalizePartyName } from '../../domain/party-name.ts';
import { normalizeTimeZone } from '../../domain/time-zone.ts';
import { hashPassword } from '../accounts/password.ts';

// The password, the LAN name and the time zone count only for the first installation; an existing one is left untouched.
export async function initializeInstallation(
  pool: Pool, initialPassword: string | undefined, initialPartyName?: string, initialTimeZone?: string,
): Promise<boolean> {
  const client = await pool.connect();
  let discardConnection = false;
  try {
    await client.query('BEGIN');
    // Serialize concurrent starts before the installation row exists.
    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [1279348292, 1]);
    const existing = await client.query('SELECT singleton FROM installation WHERE singleton = true');
    if (existing.rowCount) {
      await client.query('COMMIT');
      return false;
    }
    if (!initialPassword) {
      throw new Error('LEETNET_ADMIN_PASSWORD must be set for the first installation.');
    }
    // Without a name the default of the column applies.
    const partyName = initialPartyName === undefined ? undefined : normalizePartyName(initialPartyName);
    if (partyName === null) throw new Error('LEETNET_PARTY_NAME must have 1 to 120 characters.');

    // Empty counts as not given: Compose passes an unset variable as an empty one.
    const timeZone = initialTimeZone ? normalizeTimeZone(initialTimeZone) : undefined;
    if (timeZone === null) throw new Error('LEETNET_TIME_ZONE must be the IANA name of a time zone, such as Europe/Berlin.');

    const passwordHash = await hashPassword(initialPassword);
    // Existing groups of the same name are taken over, like the migration does.
    // The database checks the colours.
    const defaultGroup = async (name: string, color = 'neutral') => {
      const existing = await client.query<{ id: string }>(
        'SELECT id FROM groups WHERE lower(name) = lower($1) ORDER BY id LIMIT 1', [name],
      );
      const group = existing.rows[0] ?? (await client.query<{ id: string }>(
        'INSERT INTO groups (name, color) VALUES ($1, $2) RETURNING id', [name, color],
      )).rows[0];
      if (!group) throw new Error(`Could not set up the default group "${name}".`);
      // Until somebody renames it, the group shows its name in the language of the viewer.
      await client.query('UPDATE groups SET default_name = true WHERE id = $1', [group.id]);
      return group;
    };
    const group = await defaultGroup('Teilnehmer');
    const adminGroup = await defaultGroup('Admin', 'red');

    const occupiedNickname = await client.query('SELECT 1 FROM accounts WHERE nickname = $1', ['Admin']);
    if (occupiedNickname.rowCount) {
      throw new Error('Nickname "Admin" is already in use.');
    }
    const accounts = await client.query<{ id: string }>(
      'INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ($1, $2, $3, $4) RETURNING id',
      ['Admin', 'Leetnet', 'Admin', passwordHash],
    );
    const account = accounts.rows[0];
    if (!account) throw new Error('Could not set up the admin account.');
    await client.query(
      'INSERT INTO group_memberships (account_id, group_id) VALUES ($1, $2), ($1, $3)', [account.id, group.id, adminGroup.id],
    );
    await client.query(
      'INSERT INTO installation (initial_admin_id, participant_group_id, admin_group_id) VALUES ($1, $2, $3)',
      [account.id, group.id, adminGroup.id],
    );
    if (partyName) await client.query('UPDATE installation SET party_name = $1 WHERE singleton = true', [partyName]);
    if (timeZone) await client.query('UPDATE installation SET time_zone = $1 WHERE singleton = true', [timeZone]);
    await client.query('COMMIT');
    return true;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      discardConnection = true;
    }
    throw error;
  } finally {
    client.release(discardConnection);
  }
}
