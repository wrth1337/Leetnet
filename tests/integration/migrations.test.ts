import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../../', import.meta.url));

test('Flyway migrations are repeatable, detect changed checksums and verify the account and group schema.', async () => {
  try {
    const { stdout } = await run('bash', ['scripts/test-migrations.sh'], {
      cwd: root,
      maxBuffer: 16 * 1024 * 1024,
    });
    assert.match(stdout, /All migration checks passed\./);
  } catch (error) {
    if (error instanceof Error && 'stdout' in error && 'stderr' in error) {
      throw new Error(`Migration test failed:\n${String(error.stdout)}\n${String(error.stderr)}`, { cause: error });
    }
    throw error;
  }
});
