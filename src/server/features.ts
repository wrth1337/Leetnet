import 'server-only';
import { enabledFeatures, isFeatureKey, isPartActive, type FeatureKey, type FeaturePartKey } from '@/domain/features';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { recordAdminEvent } from './admin-events';
import { inTransaction } from './database';
import { readSetting } from './installation';
import { publishToAll } from './realtime/hub';

// Throws when the setting cannot be read, so a switched-off area never opens by accident.
// Read once per page render or route handler request; outside of one, every call asks the database.
export async function readEnabledFeatures(): Promise<ReadonlySet<FeatureKey>> {
  return enabledFeatures(await readSetting('disabledFeatures'));
}

// The one check "is this area switched on?" for pages, route handlers and Socket.IO.
export async function isFeatureEnabled(feature: FeatureKey): Promise<boolean> {
  return (await readEnabledFeatures()).has(feature);
}

export async function isPartEnabled(part: FeaturePartKey): Promise<boolean> {
  return isPartActive(part, await readEnabledFeatures());
}

export async function saveFeature(
  account: Parameters<typeof canPerformGlobalAction>[0] & { id: string },
  feature: unknown,
  enabled: unknown,
): Promise<'forbidden' | 'unknown' | 'invalid' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  if (!isFeatureKey(feature)) return 'unknown';
  if (enabled !== 'on' && enabled !== 'off') return 'invalid';

  await inTransaction(async (client) => {
    // Locked, so two admins switching at the same time do not undo each other.
    const { rows: [installation] } = await client.query<{ disabled: boolean }>(
      'SELECT $1 = ANY(disabled_features) AS disabled FROM installation WHERE singleton = true FOR UPDATE', [feature],
    );
    if (!installation) throw new Error('Installation has not been initialized.');
    if (installation.disabled === (enabled === 'off')) return;
    await client.query(
      `UPDATE installation SET disabled_features = ${enabled === 'on' ? 'array_remove' : 'array_append'}(disabled_features, $1)
       WHERE singleton = true`, [feature],
    );
    await recordAdminEvent(client, account, { action: 'setting.feature-switched', details: { feature, enabled: enabled === 'on' } });
  });
  publishToAll('features:changed', {});
  return 'saved';
}
