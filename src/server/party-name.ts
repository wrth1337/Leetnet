import 'server-only';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { normalizePartyName } from '@/domain/party-name';
import { recordAdminEvent } from './admin-events';
import { inTransaction } from './database';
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
  account: Parameters<typeof canPerformGlobalAction>[0] & { id: string },
  input: unknown,
): Promise<'forbidden' | 'invalid' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const name = normalizePartyName(input);
  if (name === null) return 'invalid';

  await inTransaction(async (client) => {
    const { rows: [installation] } = await client.query<{ name: string }>(
      'SELECT party_name AS name FROM installation WHERE singleton = true FOR UPDATE',
    );
    if (!installation) throw new Error('Installation has not been initialized.');
    if (installation.name === name) return;
    await client.query('UPDATE installation SET party_name = $1 WHERE singleton = true', [name]);
    await recordAdminEvent(client, account, {
      action: 'setting.party-name-changed', details: { from: installation.name, to: name },
    });
  });
  return 'saved';
}
