// Command line of the demo data: `cli.ts [de|en] [ISO time]`. The database comes from the LEETNET_DB_* variables,
// the password of all accounts from LEETNET_ADMIN_PASSWORD. `scripts/dev.sh` runs it after the initialization.
import { isLanguage } from '../../src/domain/i18n/languages';
import { getDatabasePool } from '../../src/server/database';
import { operatingSetting } from '../../src/server/environment';
import { demoParticipant } from './party';
import { demoPasswordWorks, seedDemoData } from './seed';

async function main(): Promise<void> {
  const password = operatingSetting('ADMIN_PASSWORD');
  if (!password) throw new Error('LEETNET_ADMIN_PASSWORD must be set.');
  const [language = 'de', time] = process.argv.slice(2);
  if (!isLanguage(language)) throw new Error(`Unknown language: ${language}`);
  try {
    const seeded = await seedDemoData({ password, language, now: time ? new Date(time) : new Date() });
    console.log(seeded ? 'Development data added.' : 'Development data skipped: the database is not empty.');
    if (await demoPasswordWorks(password)) {
      console.log(`Development accounts, all with the password "${password}": Admin, ${demoParticipant} (participant), Tobi (tournament crew), Bea (organiser).`);
    }
  } finally {
    await getDatabasePool().end();
  }
}

main().catch((error: unknown) => {
  console.error('Development data failed (start over with "npm run dev:reset"):', error);
  process.exitCode = 1;
});
