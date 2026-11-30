import { error } from 'node:console';
import { spawnSync } from 'node:child_process';
import { globSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

const suite = process.argv[2];
if (process.argv.length !== 3 || !['unit', 'integration', 'browser'].includes(suite)) {
  error('Usage: node scripts/run-tests.mjs <unit|integration|browser>');
  process.exit(1);
}

const root = fileURLToPath(new URL('../', import.meta.url));
const files = globSync(`tests/${suite}/**/*.test.{ts,tsx,js,mjs,cjs}`, { cwd: root }).sort();
if (files.length === 0) {
  error(`No ${suite} tests found.`);
  process.exit(1);
}

const conditions = suite === 'integration' || suite === 'browser' ? ['--conditions=react-server'] : [];
const result = spawnSync(process.execPath, [...conditions, '--import', 'tsx', '--test', ...files], {
  cwd: root,
  stdio: 'inherit',
});
if (result.error) {
  error(result.error.message);
  process.exitCode = 1;
} else {
  process.exitCode = result.status ?? 1;
}
