import 'server-only';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { checkLogo, type LogoType } from '@/domain/party-logo';
import { recordAdminEvent } from './admin-events';
import { getDatabasePool, inTransaction } from './database';
import { readSetting } from './installation';

type Admin = Parameters<typeof canPerformGlobalAction>[0] & { id: string };

// The version that goes into the address of the logo, or null without one. A logo that cannot be read
// counts as none: the letter is a fine stand-in.
export async function readLogoVersion(): Promise<number | null> {
  try {
    return await readSetting('logoVersion');
  } catch (error) {
    console.error('Could not load the LAN party logo version:', error);
    return null;
  }
}

export async function readLogo(): Promise<{ bytes: Buffer; type: LogoType } | null> {
  const { rows: [row] } = await getDatabasePool().query<{ bytes: Buffer | null; type: LogoType | null }>(
    'SELECT logo AS bytes, logo_type AS type FROM installation WHERE singleton = true',
  );
  return row?.bytes && row.type ? { bytes: row.bytes, type: row.type } : null;
}

export async function saveLogo(
  account: Admin,
  input: unknown,
): Promise<'forbidden' | 'invalid' | 'too-large' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  if (!(input instanceof Blob)) return 'invalid';
  const bytes = new Uint8Array(await input.arrayBuffer());
  const checked = checkLogo(bytes);
  if ('error' in checked) return checked.error === 'too-large' ? 'too-large' : 'invalid';

  await inTransaction(async (client) => {
    const result = await client.query(
      'UPDATE installation SET logo = $1, logo_type = $2, logo_version = logo_version + 1 WHERE singleton = true',
      [Buffer.from(bytes), checked.type],
    );
    if (result.rowCount !== 1) throw new Error('Installation has not been initialized.');
    await recordAdminEvent(client, account, { action: 'setting.logo-changed' });
  });
  return 'saved';
}

export async function removeLogo(account: Admin): Promise<'forbidden' | 'removed'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  // Removing nothing leaves the version alone, so that a repeated request changes nothing.
  await inTransaction(async (client) => {
    const result = await client.query(
      `UPDATE installation SET logo = NULL, logo_type = NULL, logo_version = logo_version + 1
       WHERE singleton = true AND logo IS NOT NULL`,
    );
    if (result.rowCount === 0) {
      const { rowCount } = await client.query('SELECT 1 FROM installation WHERE singleton = true');
      if (rowCount !== 1) throw new Error('Installation has not been initialized.');
      return;
    }
    await recordAdminEvent(client, account, { action: 'setting.logo-removed' });
  });
  return 'removed';
}

// Without a logo the tab shows this mark. It stays in step with the letter field of the sidebar.
export const defaultIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" fill="#3e4637"/>
  <path d="M8 5h3v19h13v3H8z" fill="#e9c987"/>
</svg>`;
