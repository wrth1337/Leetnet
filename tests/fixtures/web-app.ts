import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import type { TestContext } from 'node:test';
import pg from 'pg';
import { hashPassword } from '../../src/server/accounts/password';
import { isolatedInstallation } from './installation';

type Installation = ReturnType<typeof isolatedInstallation>;
type Database = Record<string, string>;

// Set by scripts/run-tests.mjs, which owns the shared database container and the app build.
function fromRunner(name: string) {
  const value = process.env[name];
  assert.ok(value, `${name} is not set. Start this test with "npm run test:integration -- <file>" or "npm run test:browser -- <file>".`);
  return value;
}

async function withClient<T>(database: Database, action: (client: pg.Client) => Promise<T>) {
  const client = new pg.Client({
    host: database.LANTERN_DB_HOST,
    port: Number(database.LANTERN_DB_PORT),
    database: database.LANTERN_DB_NAME,
    user: database.LANTERN_DB_USER,
    password: database.LANTERN_DB_PASSWORD,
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
    LANTERN_DB_HOST: '127.0.0.1',
    LANTERN_DB_PORT: fromRunner('LANTERN_TEST_DB_PORT'),
    LANTERN_DB_USER: fromRunner('LANTERN_TEST_DB_USER'),
    LANTERN_DB_PASSWORD: fromRunner('LANTERN_TEST_DB_PASSWORD'),
    LANTERN_DB_NAME: 'postgres',
  };
  const name = `lantern_test_${randomBytes(8).toString('hex')}`;
  await withClient(server, (client) => client.query(`CREATE DATABASE ${name} TEMPLATE ${fromRunner('LANTERN_TEST_TEMPLATE')}`));
  const database = { ...server, LANTERN_DB_NAME: name };
  const drop = () => withClient(server, (client) => client.query(`DROP DATABASE ${name} WITH (FORCE)`));
  const sql = psqlOutput(database);
  if (initialPassword !== fromRunner('LANTERN_TEST_ADMIN_PASSWORD')) {
    const hash = await hashPassword(initialPassword);
    await withClient(database, (client) => client.query(
      'UPDATE accounts SET password_hash = $1 WHERE id = (SELECT initial_admin_id FROM installation)', [hash],
    ));
  }
  return { installation: { sql }, database, drop };
}

// A PostgreSQL container of its own, for tests that stop or recreate the database server.
async function ownContainerDatabase(t: TestContext, initialPassword: string) {
  const installation = isolatedInstallation(t, { localDatabase: true, initialPassword });
  await installation.migrate();
  await installation.compose(['run', '--no-deps', '--rm', 'initialize']);
  const { stdout: address } = await installation.compose(['port', 'db', '5432']);
  const port = new URL(`http://${address.trim()}`).port;
  assert.ok(port);
  return { installation, database: { ...installation.database, LANTERN_DB_HOST: '127.0.0.1', LANTERN_DB_PORT: port } };
}

async function startWebApp(t: TestContext, database: Database, dispose?: () => Promise<unknown>, env?: Record<string, string>) {
  const buildDir = fromRunner('LANTERN_TEST_BUILD_DIR');
  const server = spawn(process.execPath, ['build/server.mjs', '--hostname', '127.0.0.1', '--port', '0'], {
    cwd: buildDir,
    env: { ...process.env, ...database, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(async () => {
    try {
      if (server.pid && server.exitCode === null && server.signalCode === null) {
        const closed = once(server, 'close');
        server.kill();
        // Open browser connections can delay a graceful shutdown.
        const forced = setTimeout(() => server.kill('SIGKILL'), 5_000);
        await closed;
        clearTimeout(forced);
      }
    } finally {
      await dispose?.();
    }
  });

  let output = '';
  const origin = await new Promise<string>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`The web server did not start in time:\n${output}`)), 30_000);
    server.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      output += chunk;
      const address = output.match(/Ready on (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
      if (address) {
        clearTimeout(timeout);
        resolve(address);
      }
    });
    server.stderr.setEncoding('utf8').on('data', (chunk: string) => { output += chunk; });
    server.once('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    server.once('close', (code) => {
      clearTimeout(timeout);
      reject(new Error(`The web server exited (${code}):\n${output}`));
    });
  });
  return { origin, output: () => output };
}

async function webApp<Setup extends { sql: Installation['sql'] }>(
  t: TestContext, installation: Setup, database: Database, dispose?: () => Promise<unknown>, env?: Record<string, string>,
) {
  const app = await startWebApp(t, database, dispose, env);
  const { origin } = app;
  const request = (path: string, init?: RequestInit) => fetch(new URL(path, origin), {
    ...init,
    redirect: 'manual',
    signal: AbortSignal.timeout(30_000),
  }).catch((error: unknown) => {
    throw new Error(`HTTP request to ${path} failed:\n${app.output()}`, { cause: error });
  });
  const login = (nickname: string, password: string) => request('/login', {
    method: 'POST',
    headers: { Origin: origin },
    body: new URLSearchParams({ nickname, password }),
  });
  return { origin, installation, request, login, output: app.output };
}

export function startInstalledWebApp(
  t: TestContext, initialPassword: string, options: { ownDatabase: true },
): ReturnType<typeof webApp<Installation>>;
export function startInstalledWebApp(
  t: TestContext, initialPassword: string, options?: { env: Record<string, string> },
): ReturnType<typeof webApp<{ sql: Installation['sql'] }>>;
export async function startInstalledWebApp(
  t: TestContext, initialPassword: string, options?: { ownDatabase?: true; env?: Record<string, string> },
) {
  if (options?.ownDatabase) {
    const { installation, database } = await ownContainerDatabase(t, initialPassword);
    return webApp(t, installation, database);
  }
  const { installation, database, drop } = await copiedDatabase(initialPassword);
  return webApp(t, installation, database, drop, options?.env);
}
