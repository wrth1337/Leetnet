import 'server-only';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { eventTimeZone, normalizeTimeZone, applyTimeZone } from '@/domain/time-zone';
import { recordAdminEvent } from './admin-events';
import { getDatabasePool, inTransaction } from './database';
import { readSetting } from './installation';

// Reads the stored time zone and makes it the one of this process. Without a database the last one stays.
export async function readTimeZone(): Promise<string> {
  try {
    applyTimeZone(await readSetting('timeZone'));
  } catch (error) {
    console.error('Could not load the time zone:', error);
  }
  return eventTimeZone();
}

// Before the first request, for the entry points that format times without rendering a page.
export async function loadTimeZone(): Promise<void> {
  try {
    const { rows: [installation] } = await getDatabasePool().query<{ timeZone: string }>(
      'SELECT time_zone AS "timeZone" FROM installation WHERE singleton = true',
    );
    if (installation) applyTimeZone(installation.timeZone);
  } catch (error) {
    console.error('Could not load the time zone:', error);
  }
}

export async function saveTimeZone(
  account: Parameters<typeof canPerformGlobalAction>[0] & { id: string },
  input: unknown,
): Promise<'forbidden' | 'invalid' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const timeZone = normalizeTimeZone(input);
  if (timeZone === null) return 'invalid';

  await inTransaction(async (client) => {
    const { rows: [installation] } = await client.query<{ timeZone: string }>(
      'SELECT time_zone AS "timeZone" FROM installation WHERE singleton = true FOR UPDATE',
    );
    if (!installation) throw new Error('Installation has not been initialized.');
    if (installation.timeZone === timeZone) return;
    await client.query('UPDATE installation SET time_zone = $1 WHERE singleton = true', [timeZone]);
    await recordAdminEvent(client, account, {
      action: 'setting.time-zone-changed', details: { from: installation.timeZone, to: timeZone },
    });
  });
  // Only after the commit.
  applyTimeZone(timeZone);
  return 'saved';
}
