import 'server-only';
import { cache } from 'react';
import { enabledFeatures, isFeatureKey, isPartActive, type FeatureKey, type FeaturePartKey } from '@/domain/features';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { getDatabasePool } from './database';
import { publishToAll } from './realtime/hub';

// Throws when the setting cannot be read, so a switched-off area never opens by accident.
// Cached per page render; outside of one, every call asks the database.
export const readEnabledFeatures = cache(async (): Promise<ReadonlySet<FeatureKey>> => {
  const { rows: [installation] } = await getDatabasePool().query<{ disabled_features: string[] }>(
    'SELECT disabled_features FROM installation WHERE singleton = true',
  );
  if (!installation) throw new Error('Installation has not been initialized.');
  return enabledFeatures(installation.disabled_features);
});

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
