import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { isolatedInstallation, root } from './installation';

async function startWebApp(t: TestContext, database: Record<string, string>) {
  const appDir = await mkdtemp(join(tmpdir(), 'lantern-web-test-'));
  try {
    const files = ['package.json', 'next.config.mjs', 'tsconfig.json', 'src', 'public'];
    for (const file of files) {
      await cp(join(root, file), join(appDir, file), { recursive: true });
    }
    await symlink(join(root, 'node_modules'), join(appDir, 'node_modules'), 'dir');
  } catch (error) {
    await rm(appDir, { recursive: true, force: true });
    throw error;
  }

  const server = spawn(process.execPath, [
    'node_modules/next/dist/bin/next', 'dev', '--webpack', '--hostname', '127.0.0.1', '--port', '0',
  ], {
    cwd: appDir,
    env: { ...process.env, ...database, NEXT_TELEMETRY_DISABLED: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(async () => {
    try {
      if (server.pid && server.exitCode === null && server.signalCode === null) {
        const closed = once(server, 'close');
        server.kill();
        await closed;
      }
    } finally {
      await rm(appDir, { recursive: true, force: true });
    }
  });

  // Use a separate Next.js cache so the local development server can keep running.
  let output = '';
  const origin = await new Promise<string>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Next.js did not start in time:\n${output}`)), 30_000);
    server.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      output += chunk;
      const address = output.match(/Local:\s+(http:\/\/127\.0\.0\.1:\d+)/)?.[1];
      if (address && output.includes('Ready in')) {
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
      reject(new Error(`Next.js exited (${code}):\n${output}`));
    });
  });
  return { origin, output: () => output };
}

export async function startInstalledWebApp(t: TestContext, initialPassword: string) {
  const installation = isolatedInstallation(t, { localDatabase: true, initialPassword });
  await installation.migrate();
  await installation.compose(['run', '--no-deps', '--rm', 'initialize']);
  const { stdout: address } = await installation.compose(['port', 'db', '5432']);
  const port = new URL(`http://${address.trim()}`).port;
  assert.ok(port);
  const app = await startWebApp(t, {
    ...installation.database,
    LANTERN_DB_HOST: '127.0.0.1',
    LANTERN_DB_PORT: port,
  });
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
