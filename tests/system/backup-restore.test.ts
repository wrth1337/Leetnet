import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../../', import.meta.url));

test('Eine PostgreSQL-Sicherung stellt Konten, Gruppen und ihre Beziehungen wieder her.', async () => {
  try {
    const { stdout } = await run('bash', ['scripts/test-backup-restore.sh'], {
      cwd: root,
      maxBuffer: 16 * 1024 * 1024,
    });
    assert.match(stdout, /Backup and restore verification passed\./);
  } catch (error) {
    if (error instanceof Error && 'stdout' in error && 'stderr' in error) {
      throw new Error(`Backup and restore test failed:\n${String(error.stdout)}\n${String(error.stderr)}`, { cause: error });
    }
    throw error;
  }
});
