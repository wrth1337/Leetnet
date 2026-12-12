import 'server-only';
import { enabledFeatures, isFeatureKey, isPartActive, type FeatureKey, type FeaturePartKey } from '@/domain/features';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { getDatabasePool } from './database';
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
  account: Parameters<typeof canPerformGlobalAction>[0],
  feature: unknown,
  enabled: unknown,
): Promise<'forbidden' | 'unknown' | 'invalid' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  if (!isFeatureKey(feature)) return 'unknown';
  if (enabled !== 'on' && enabled !== 'off') return 'invalid';

  // One statement, so two admins switching at the same time do not undo each other.
  const result = await getDatabasePool().query(
    `UPDATE installation SET disabled_features = ${enabled === 'on'
      ? 'array_remove(disabled_features, $1)'
      : 'array_append(array_remove(disabled_features, $1), $1)'} WHERE singleton = true`,
    [feature],
  );
  if (result.rowCount !== 1) throw new Error('Installation has not been initialized.');
  publishToAll('features:changed', {});
  return 'saved';
}
