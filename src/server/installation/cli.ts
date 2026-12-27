import 'server-only';
import { createDatabasePool } from '../database.ts';
import { operatingSetting } from '../environment.ts';
import { initializeInstallation } from './initialize.ts';

async function main(): Promise<void> {
  const pool = createDatabasePool();
  try {
    const initialized = await initializeInstallation(
      pool, operatingSetting('ADMIN_PASSWORD'), operatingSetting('PARTY_NAME'), operatingSetting('TIME_ZONE'),
    );
    console.log(initialized ? 'Installation initialized.' : 'Installation already initialized.');
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error('Installation failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
