import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { open, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
    // The port of the local database on this host; 0 lets Docker choose one.
    databasePort = 0,
    isolatedNetwork = false,
    migrationsDirectory = `${root}db/migrations`,
    webBindAddress = '127.0.0.1',
    // Automatic backups into this folder.
    backupDirectory = undefined as string | undefined,
    backupInterval = '5s',
    backupKeep = 2,
    // With the TLS proxy on this port of the host; the certificate is made for these names.
    https = undefined as { port: number; names: string } | undefined,
  } = {},
) {
  // The run prefix lets the test runner remove whatever an aborted test left behind.
  const runId = process.env.LEETNET_TEST_RUN ?? `leetnet-test-run-${process.pid}-adhoc`;
  const project = `${runId}-${randomBytes(8).toString('hex')}`;
  const webImage = `${project}-web:test`;
  const proxyImage = `${project}-proxy:test`;
  const builtImages: string[] = [];
  // Created here, as Docker would create a missing one for root.
  const backups = backupDirectory ?? join(tmpdir(), `${project}-backups`);
  if (!backupDirectory) mkdirSync(backups);
  const database = {
    LEETNET_DB_NAME: 'leetnet_init_test',
    LEETNET_DB_USER: 'leetnet_init_test',
    LEETNET_DB_PASSWORD: 'leetnet_init_test_only',
  };
  const environment = {
    ...process.env,
    ...database,
    LEETNET_DB_PORT: String(databasePort),
    LEETNET_ADMIN_PASSWORD: initialPassword,
    LEETNET_MIGRATIONS_DIR: migrationsDirectory,
    LEETNET_WEB_IMAGE: webImage,
    LEETNET_WEB_BIND_ADDRESS: webBindAddress,
    LEETNET_WEB_PORT: '0',
    // Off unless a test asks for them, and never into the checkout.
    LEETNET_BACKUP_INTERVAL: backupDirectory ? backupInterval : '0',
    LEETNET_BACKUP_DIR: backups,
    LEETNET_BACKUP_KEEP: String(backupKeep),
    LEETNET_PROXY_IMAGE: proxyImage,
    ...(https && {
      LEETNET_HTTPS: 'on', LEETNET_HTTPS_PORT: String(https.port), LEETNET_HTTPS_NAMES: https.names,
      LEETNET_HTTPS_BIND_ADDRESS: '127.0.0.1',
    }),
  };
  const base = ['compose', '--env-file', '/dev/null', '-p', project, '-f', `${root}compose.yaml`, '-f', `${root}compose.build.yaml`];
  if (localDatabase) base.push('-f', `${root}compose.local.yaml`);
  if (https) base.push('--profile', 'https');
  if (isolatedNetwork) base.push('-f', `${root}tests/fixtures/compose.offline.yaml`);
  const compose = async (args: string[], overrides: Record<string, string> = {}) => {
    return run('docker', [...base, ...args], {
      cwd: root,
      env: { ...environment, ...overrides },
      maxBuffer: 16 * 1024 * 1024,
    });
  };
  // Like `compose`, with a file as binary input or output, as backup and restore need it.
  const composeWithFile = async (args: string[], { input, output }: { input?: string; output?: string }) => {
    const file = await open((input ?? output)!, input ? 'r' : 'wx');
    try {
      const child = spawn('docker', [...base, ...args], {
        cwd: root,
        env: environment,
        stdio: [input ? file.fd : 'ignore', output ? file.fd : 'ignore', 'pipe'],
      });
      let errors = '';
      child.stderr!.on('data', (data: Buffer) => { errors += data.toString(); });
      const code = await new Promise<number | null>((resolve, reject) => {
        child.once('error', reject);
        child.once('close', resolve);
      });
      if (code !== 0) throw new Error(`docker compose ${args.join(' ')} failed with ${code}: ${errors}`);
    } finally {
      await file.close();
    }
  };
  // Points the services and `sql` at another database of the same server, such as a restored one.
  const useDatabase = (name: string) => {
    database.LEETNET_DB_NAME = name;
    environment.LEETNET_DB_NAME = name;
  };
  t.after(async () => {
    await compose(['down', '--volumes', '--remove-orphans']);
    if (builtImages.length) await run('docker', ['image', 'rm', ...builtImages]);
    if (!backupDirectory) await rm(backups, { recursive: true, force: true });
  });
  // One image serves the initialization and the webapp.
  const build = async () => {
    await compose(['build', 'web', ...(https ? ['proxy'] : [])]);
    if (!builtImages.length) builtImages.push(webImage, ...(https ? [proxyImage] : []));
  };
  const sql = async (statement: string) => {
    const { stdout } = await compose([
      'exec', '-T', 'db', 'psql', '-X', '-v', 'ON_ERROR_STOP=1',
      '-U', database.LEETNET_DB_USER, '-d', database.LEETNET_DB_NAME, '-Atqc', statement,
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
  return { compose, composeWithFile, useDatabase, sql, build, migrate, startWeb, database, project };
}
