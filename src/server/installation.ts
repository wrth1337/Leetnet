import 'server-only';
import { cache } from 'react';
import { getDatabasePool } from './database';
import { scoped } from './request-scope';

// A setting that was read, or the reason it was not.
type Setting<Value> = { value: Value } | { failure: unknown };

// logoVersion is null without a logo.
type Installation = { partyName: Setting<string>; disabledFeatures: Setting<string[]>; logoVersion: Setting<number | null>; timeZone: Setting<string> };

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
    const { rows: [installation] } = await getDatabasePool().query<{ partyName: string; disabledFeatures: string[]; logoVersion: number | null; timeZone: string }>(
      `SELECT party_name AS "partyName", disabled_features AS "disabledFeatures", time_zone AS "timeZone",
         CASE WHEN logo IS NOT NULL THEN logo_version END AS "logoVersion"
       FROM installation WHERE singleton = true`,
    );
    if (!installation) throw new Error('Installation has not been initialized.');
    return {
      partyName: { value: installation.partyName },
      disabledFeatures: { value: installation.disabledFeatures },
      logoVersion: { value: installation.logoVersion },
      timeZone: { value: installation.timeZone },
    };
  } catch {
    // One setting can be unreadable while the other is fine, and each caller decides what that means for it:
    // an unknown name only costs the name, unknown switches close the areas.
    const [partyName, disabledFeatures, logoVersion, timeZone] = await Promise.all([
      settled(() => readColumn<string>('party_name')), settled(() => readColumn<string[]>('disabled_features')),
      settled(() => readColumn<number | null>('CASE WHEN logo IS NOT NULL THEN logo_version END')),
      settled(() => readColumn<string>('time_zone')),
    ]);
    return { partyName, disabledFeatures, logoVersion, timeZone };
  }
}

// The one row of settings every page and route reads: the party name, the time zone and the switched-off areas, in one query.
// Read once per page render (React `cache()`) or route handler request (`runInRequestScope`).
const inRender = cache(() => scoped(key, loadInstallation));

export async function readSetting<Name extends keyof Installation>(name: Name): Promise<Installation[Name] extends Setting<infer Value> ? Value : never> {
  const setting = (await inRender())[name] as Setting<never>;
  if ('failure' in setting) throw setting.failure;
  return setting.value;
}
