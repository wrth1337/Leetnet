import 'server-only';
import { cache } from 'react';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { normalizePartyName } from '@/domain/party-name';
import { getDatabasePool } from './database';

export const readPartyName = cache(async (): Promise<string | null> => {
  try {
    const { rows: [installation] } = await getDatabasePool().query<{ party_name: string }>(
      'SELECT party_name FROM installation WHERE singleton = true',
    );
    if (!installation) throw new Error('Installation has not been initialized.');
    return installation.party_name;
  } catch (error) {
    console.error('Could not load the LAN party name:', error);
    return null;
  }
});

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
