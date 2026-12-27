import assert from 'node:assert/strict';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import pg from 'pg';
import { hashPassword } from '../../src/server/accounts/password';
import { isolatedInstallation } from './installation';
import { closeOpenPages } from './open-pages';

type Installation = ReturnType<typeof isolatedInstallation>;
type Database = Record<string, string>;

// Set by scripts/run-tests.mjs, which owns the shared database container and the app build.
function fromRunner(name: string) {
  const value = process.env[name];
  assert.ok(value, `${name} is not set. Start this test with "npm run test:integration -- <file>" or "npm run test:browser -- <file>".`);
  return value;
}

// A connection of the test's own, to hold locks across requests. Closed when the test ends.
export async function databaseClient(t: TestContext, database: Database) {
  const client = new pg.Client({
    host: database.LEETNET_DB_HOST,
    port: Number(database.LEETNET_DB_PORT),
    database: database.LEETNET_DB_NAME,
    user: database.LEETNET_DB_USER,
    password: database.LEETNET_DB_PASSWORD,
  });
  await client.connect();
  // The database may be dropped before this runs.
  client.on('error', () => {});
  t.after(() => client.end());
  return client;
}

async function withClient<T>(database: Database, action: (client: pg.Client) => Promise<T>) {
  const client = new pg.Client({
    host: database.LEETNET_DB_HOST,
    port: Number(database.LEETNET_DB_PORT),
    database: database.LEETNET_DB_NAME,
    user: database.LEETNET_DB_USER,
    password: database.LEETNET_DB_PASSWORD,
    // Keep PostgreSQL's text representation, as psql prints it.
    types: { getTypeParser: () => (value: string) => value },
  });
  await client.connect();
  try {
    return await action(client);
  } finally {
    await client.end();
  }
}

// Same output as `psql -Atq`: one line per row, columns separated by "|", NULL empty.
const psqlOutput = (database: Database) => (statement: string) => withClient(database, async (client) => {
  const results = [await client.query({ text: statement, rowMode: 'array' })].flat();
  return results.flatMap((result) => result.rows.map((row: (string | null)[]) => row.join('|'))).join('\n').trim();
});

// A fresh copy of the migrated and initialized template database for one test. Exported for tests that run
// server modules in their own process; call drop() when done.
export async function copiedDatabase(initialPassword: string) {
  const server: Database = {
    LEETNET_DB_HOST: '127.0.0.1',
    LEETNET_DB_PORT: fromRunner('LEETNET_TEST_DB_PORT'),
    LEETNET_DB_USER: fromRunner('LEETNET_TEST_DB_USER'),
    LEETNET_DB_PASSWORD: fromRunner('LEETNET_TEST_DB_PASSWORD'),
    LEETNET_DB_NAME: 'postgres',
  };
  const name = `leetnet_test_${randomBytes(8).toString('hex')}`;
  await withClient(server, (client) => client.query(`CREATE DATABASE ${name} TEMPLATE ${fromRunner('LEETNET_TEST_TEMPLATE')}`));
  const database = { ...server, LEETNET_DB_NAME: name };
  const drop = () => withClient(server, (client) => client.query(`DROP DATABASE ${name} WITH (FORCE)`));
  const sql = psqlOutput(database);
  if (initialPassword !== fromRunner('LEETNET_TEST_ADMIN_PASSWORD')) {
    const hash = await hashPassword(initialPassword);
    await withClient(database, (client) => client.query(
      'UPDATE accounts SET password_hash = $1 WHERE id = (SELECT initial_admin_id FROM installation)', [hash],
    ));
  }
  return { installation: { sql }, database, drop };
}

// A free port below the range the system takes outgoing ports from. A port Docker chose lies inside it, and another
// test may hold it by the time the database container is recreated with it.
async function lastingPort(): Promise<number> {
  for (;;) {
    const port = randomInt(20_000, 32_000);
    const probe = createServer();
    const free = await new Promise<boolean>((resolve) => {
      probe.once('error', () => resolve(false));
      probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
    });
    if (free) return port;
  }
}

// A PostgreSQL container of its own, for tests that stop or recreate the database server.
async function ownContainerDatabase(t: TestContext, initialPassword: string) {
  const installation = isolatedInstallation(t, { localDatabase: true, initialPassword, databasePort: await lastingPort() });
  await installation.migrate();
  await installation.compose(['run', '--no-deps', '--rm', 'initialize']);
  const { stdout: address } = await installation.compose(['port', 'db', '5432']);
  const port = new URL(`http://${address.trim()}`).port;
  assert.ok(port);
  return { installation, database: { ...installation.database, LEETNET_DB_HOST: '127.0.0.1', LEETNET_DB_PORT: port } };
}

async function startWebApp(
  t: TestContext, database: Database, dispose?: () => Promise<unknown>, env?: Record<string, string | undefined>,
) {
  const buildDir = fromRunner('LEETNET_TEST_BUILD_DIR');
  // Each server stores its files in a directory of its own, which outlives a restart.
  const filesDir = await mkdtemp(join(tmpdir(), 'leetnet-files-'));
  let output = '';
  let server: ChildProcessWithoutNullStreams;

  const spawnServer = () => {
    server = spawn(process.execPath, ['build/server.mjs', '--hostname', '127.0.0.1', '--port', '0'], {
      cwd: buildDir,
      env: {
        ...process.env, ...database, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
        LEETNET_FILES_DIR: filesDir, LEETNET_FILES_RESERVE_MB: '0', ...env,
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const started = server;
    const from = output.length;
    return new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`The web server did not start in time:\n${output}`)), 30_000);
      let ready = false;
      started.stdout.setEncoding('utf8').on('data', (chunk: string) => {
        output += chunk;
        const address = !ready && output.slice(from).match(/Ready on (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
        if (address) {
          ready = true;
          clearTimeout(timeout);
          resolve(address);
        }
      });
      started.stderr.setEncoding('utf8').on('data', (chunk: string) => { output += chunk; });
      started.once('error', (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      started.once('close', (code) => {
        clearTimeout(timeout);
        reject(new Error(`The web server exited (${code}):\n${output}`));
      });
    });
  };

  const stop = async (signal: NodeJS.Signals) => {
    if (!server.pid || server.exitCode !== null || server.signalCode !== null) return;
    const closed = once(server, 'close');
    server.kill(signal);
    // Open browser connections can delay a graceful shutdown.
    const forced = setTimeout(() => server.kill('SIGKILL'), 5_000);
    await closed;
    clearTimeout(forced);
  };

  t.after(async () => {
    try {
      // The test usually closes its browser only after this hook, so its pages close first.
      await closeOpenPages();
      // Killed at once: a graceful shutdown waits five seconds for connections that are still open, and files and
      // database are thrown away anyway.
      await stop('SIGKILL');
    } finally {
      await rm(filesDir, { recursive: true, force: true });
      await dispose?.();
    }
  });

  const app = {
    origin: await spawnServer(),
    filesDir: env?.LEETNET_FILES_DIR ?? filesDir,
    output: () => output,
    pid: () => server.pid!,
    // Kills the server without a chance to clean up, as a crash or power cut would, and starts it again with the
    // same database and storage. The new server listens on another port.
    async restart() {
      await stop('SIGKILL');
      app.origin = await spawnServer();
    },
  };
  return app;
}

async function webApp<Setup extends { sql: Installation['sql'] }>(
  t: TestContext, installation: Setup, database: Database, dispose?: () => Promise<unknown>, env?: Record<string, string | undefined>,
) {
  const app = await startWebApp(t, database, dispose, env);
  const request = (path: string, init?: RequestInit) => fetch(new URL(path, app.origin), {
    ...init,
    redirect: 'manual',
    signal: AbortSignal.timeout(30_000),
  }).catch((error: unknown) => {
    throw new Error(`HTTP request to ${path} failed:\n${app.output()}`, { cause: error });
  });
  const login = (nickname: string, password: string) => request('/login', {
    method: 'POST',
    headers: { Origin: app.origin },
    body: new URLSearchParams({ nickname, password }),
  });
  return {
    // After restart() the server has another origin; read it again.
    get origin() { return app.origin; },
    installation, request, login, database, filesDir: app.filesDir, output: app.output, pid: app.pid, restart: app.restart,
  };
}

export function startInstalledWebApp(
  t: TestContext, initialPassword: string, options: { ownDatabase: true },
): ReturnType<typeof webApp<Installation>>;
export function startInstalledWebApp(
  t: TestContext, initialPassword: string, options?: { env: Record<string, string | undefined> },
): ReturnType<typeof webApp<{ sql: Installation['sql'] }>>;
export async function startInstalledWebApp(
  t: TestContext, initialPassword: string, options?: { ownDatabase?: true; env?: Record<string, string | undefined> },
) {
  if (options?.ownDatabase) {
    const { installation, database } = await ownContainerDatabase(t, initialPassword);
    return webApp(t, installation, database);
  }
  const { installation, database, drop } = await copiedDatabase(initialPassword);
  return webApp(t, installation, database, drop, options?.env);
}

// Starts a server that is expected to refuse to run, and returns what it printed.
export async function webAppStartFailure(t: TestContext, env: Record<string, string>) {
  const { database, drop } = await copiedDatabase(fromRunner('LEETNET_TEST_ADMIN_PASSWORD'));
  const server = spawn(process.execPath, ['build/server.mjs', '--hostname', '127.0.0.1', '--port', '0'], {
    cwd: fromRunner('LEETNET_TEST_BUILD_DIR'),
    env: { ...process.env, ...database, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(async () => {
    server.kill('SIGKILL');
    await drop();
  });
  let output = '';
  server.stdout.setEncoding('utf8').on('data', (chunk: string) => { output += chunk; });
  server.stderr.setEncoding('utf8').on('data', (chunk: string) => { output += chunk; });
  const [code] = await once(server, 'close', { signal: AbortSignal.timeout(30_000) });
  return { code: code as number | null, output };
}
