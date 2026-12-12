import 'server-only';
import { cache } from 'react';
import { getDatabasePool } from './database';
import { scoped } from './request-scope';

// A setting that was read, or the reason it was not.
type Setting<Value> = { value: Value } | { failure: unknown };

type Installation = { partyName: Setting<string>; disabledFeatures: Setting<string[]> };

const key = Symbol('installation');

const settled = async <Value>(read: () => Promise<Value>): Promise<Setting<Value>> => {
  try {
    return { value: await read() };
  } catch (failure) {
    return { failure };
  }
};

const readColumn = async <Value>(column: string): Promise<Value> => {
  const { rows: [installation] } = await getDatabasePool().query<{ value: Value }>(
    `SELECT ${column} AS value FROM installation WHERE singleton = true`,
  );
  if (!installation) throw new Error('Installation has not been initialized.');
  return installation.value;
};

async function loadInstallation(): Promise<Installation> {
  try {
    const { rows: [installation] } = await getDatabasePool().query<{ partyName: string; disabledFeatures: string[] }>(
      'SELECT party_name AS "partyName", disabled_features AS "disabledFeatures" FROM installation WHERE singleton = true',
    );
    if (!installation) throw new Error('Installation has not been initialized.');
    return { partyName: { value: installation.partyName }, disabledFeatures: { value: installation.disabledFeatures } };
  } catch {
    // One setting can be unreadable while the other is fine, and each caller decides what that means for it:
    // an unknown name only costs the name, unknown switches close the areas.
    const [partyName, disabledFeatures] = await Promise.all([
      settled(() => readColumn<string>('party_name')), settled(() => readColumn<string[]>('disabled_features')),
    ]);
    return { partyName, disabledFeatures };
  }
}

// The one row of settings every page and route reads: the party name and the switched-off areas, in one query.
// Read once per page render (React `cache()`) or route handler request (`runInRequestScope`).
const inRender = cache(() => scoped(key, loadInstallation));

export async function readSetting<Name extends keyof Installation>(name: Name): Promise<Installation[Name] extends Setting<infer Value> ? Value : never> {
  const setting = (await inRender())[name] as Setting<never>;
  if ('failure' in setting) throw setting.failure;
  return setting.value;
}
