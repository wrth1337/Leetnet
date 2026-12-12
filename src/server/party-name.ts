import 'server-only';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { normalizePartyName } from '@/domain/party-name';
import { getDatabasePool } from './database';
import { readSetting } from './installation';

export async function readPartyName(): Promise<string | null> {
  try {
    return await readSetting('partyName');
  } catch (error) {
    console.error('Could not load the LAN party name:', error);
    return null;
  }
}

export async function savePartyName(
  account: Parameters<typeof canPerformGlobalAction>[0],
  input: unknown,
): Promise<'forbidden' | 'invalid' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const name = normalizePartyName(input);
  if (name === null) return 'invalid';

  const result = await getDatabasePool().query(
    'UPDATE installation SET party_name = $1 WHERE singleton = true', [name],
  );
  if (result.rowCount !== 1) throw new Error('Installation has not been initialized.');
  return 'saved';
}
