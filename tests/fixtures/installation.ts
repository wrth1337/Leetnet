import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
export const root = fileURLToPath(new URL('../../', import.meta.url));

export function isolatedInstallation(
  t: TestContext,
  {
    initialPassword = 'Startpasswort-123',
    localDatabase = false,
    isolatedNetwork = false,
    migrationsDirectory = `${root}db/migrations`,
    webBindAddress = '127.0.0.1',
  } = {},
) {
  // The run prefix lets the test runner remove whatever an aborted test left behind.
  const runId = process.env.LANTERN_TEST_RUN ?? `lantern-test-run-${process.pid}-adhoc`;
  const project = `${runId}-${randomBytes(8).toString('hex')}`;
  const image = `${project}:test`;
  const webImage = `${project}-web:test`;
  let imageBuilt = false;
  let webImageBuilt = false;
  const database = {
    LANTERN_DB_NAME: 'lantern_init_test',
    LANTERN_DB_USER: 'lantern_init_test',
    LANTERN_DB_PASSWORD: 'lantern_init_test_only',
  };
  const environment = {
    ...process.env,
    ...database,
    LANTERN_DB_PORT: '0',
    LANTERN_ADMIN_PASSWORD: initialPassword,
    LANTERN_MIGRATIONS_DIR: migrationsDirectory,
    LANTERN_INITIALIZER_IMAGE: image,
    LANTERN_WEB_IMAGE: webImage,
    LANTERN_WEB_BIND_ADDRESS: webBindAddress,
    LANTERN_WEB_PORT: '0',
  };
  const base = ['compose', '--env-file', '/dev/null', '-p', project, '-f', `${root}compose.yaml`];
  if (localDatabase) base.push('-f', `${root}compose.local.yaml`);
  if (isolatedNetwork) base.push('-f', `${root}tests/fixtures/compose.offline.yaml`);
  const compose = async (args: string[], overrides: Record<string, string> = {}) => {
    return run('docker', [...base, ...args], {
      cwd: root,
      env: { ...environment, ...overrides },
      maxBuffer: 16 * 1024 * 1024,
    });
  };
  t.after(async () => {
    await compose(['down', '--volumes', '--remove-orphans']);
    if (imageBuilt) await run('docker', ['image', 'rm', image]);
    if (webImageBuilt) await run('docker', ['image', 'rm', webImage]);
  });
  const build = async () => {
    await compose(['build', 'initialize']);
    imageBuilt = true;
  };
  const buildWeb = async () => {
    await compose(['build', 'web']);
    webImageBuilt = true;
  };
  const sql = async (statement: string) => {
    const { stdout } = await compose([
      'exec', '-T', 'db', 'psql', '-X', '-v', 'ON_ERROR_STOP=1',
      '-U', database.LANTERN_DB_USER, '-d', database.LANTERN_DB_NAME, '-Atqc', statement,
    ]);
    return stdout.trim();
  };
  const migrate = async () => {
    await build();
    await compose(['up', '-d', '--wait', 'db']);
    await compose(['run', '--rm', 'flyway']);
  };
  const startWeb = async () => {
    const service = isolatedNetwork ? 'test-gateway' : 'web';
    await compose(['up', '--pull', 'never', '--no-build', '-d', ...(isolatedNetwork ? [service] : [])]);
    const { stdout: address } = await compose(['port', service, '3000']);
    const url = new URL(`http://${address.trim()}`);
    if (url.hostname === '0.0.0.0') url.hostname = '127.0.0.1';
    const origin = url.origin;
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      try {
        if ((await fetch(origin, { signal: AbortSignal.timeout(2_000) })).ok) return origin;
      } catch {
        // The container can need a moment to start listening.
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    const services = isolatedNetwork ? ['web', service] : ['web'];
    throw new Error(`Webapp did not start at ${origin}: ${(await compose(['logs', '--no-color', ...services])).stdout}`);
  };
  return { compose, sql, build, buildWeb, migrate, startWeb, database, project };
}
