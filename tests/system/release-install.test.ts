import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, stat, writeFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { root } from '../fixtures/installation';

const run = promisify(execFile);
const password = 'Startpasswort-123';

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '0.0.0.0', resolve));
  const { port } = server.address() as { port: number };
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test('The offline release installs, backs up, restores and updates an installation.', async (t) => {
  // Everything carries the run prefix, so that the test runner can remove what an aborted test leaves behind.
  const runId = process.env.LEETNET_TEST_RUN ?? `leetnet-test-run-${process.pid}-adhoc`;
  const project = `${runId}-${randomBytes(4).toString('hex')}`;
  const prefix = `${project}-release`;
  const work = await mkdtemp(join(tmpdir(), 'leetnet-release-'));
  const dist = join(work, 'dist');
  const folder = join(work, 'leetnet');
  const files = join(work, 'files');
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const images = (version: string) => [`${prefix}/leetnet-web:${version}`, `${prefix}/leetnet-migrate:${version}`];
  const environment: NodeJS.ProcessEnv = { ...process.env, COMPOSE_PROJECT_NAME: project, LANG: 'de_DE.UTF-8', LC_ALL: '' };

  // Only `install` sees the project name; afterwards .env keeps it.
  const leetnet = async (args: string[], variables: Record<string, string> = {}) => {
    const env = { ...environment, ...variables };
    if (args[0] !== 'install') delete env.COMPOSE_PROJECT_NAME;
    const { stdout, stderr } = await run(join(folder, 'leetnet'), args, {
      env, maxBuffer: 16 * 1024 * 1024,
    });
    return stdout + stderr;
  };
  const compose = async (args: string[]) => (await run('docker', [
    'compose', '--project-directory', folder, '-f', join(folder, 'compose.yaml'), '--env-file', join(folder, '.env'), ...args,
  ], { env: environment })).stdout.trim();
  const sql = (statement: string) => compose(['exec', '-T', 'db', 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'lantern', '-d', 'lantern', '-Atqc', statement]);
  const inWeb = (command: string) => compose(['exec', '-T', 'web', 'sh', '-c', command]);
  const release = async (version: string) => {
    await run('bash', ['scripts/release.sh', version], {
      cwd: root, maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, LEETNET_IMAGE_PREFIX: prefix, LEETNET_DIST_DIR: dist },
    });
    // Only images.tar of the offline archive can bring them back.
    await run('docker', ['image', 'rm', ...images(version)]);
    return join(dist, `leetnet-${version}-offline-amd64.tar.gz`);
  };
  const login = async () => {
    const response = await fetch(`${origin}/login`, {
      method: 'POST', headers: { Origin: origin },
      body: new URLSearchParams({ nickname: 'Admin', password }), redirect: 'manual',
    });
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/account');
  };
  const title = async () => (await (await fetch(origin)).text()).match(/<title>([^<]*)<\/title>/)?.[1];
  const backups = async () => (await readdir(join(folder, 'backups'))).sort();

  t.after(async () => {
    await compose(['down', '--volumes', '--remove-orphans']).catch(() => undefined);
    // The files belong to the container user, not necessarily to the user who runs the tests.
    await run('docker', ['run', '--rm', '--user', '0', '-v', `${work}:/work`, '--entrypoint', 'rm', 'postgres:17.11-alpine', '-rf', '/work/files']);
    await run('docker', ['image', 'rm', ...images('9.9.0'), ...images('9.9.1')]).catch(() => undefined);
    await rm(work, { recursive: true, force: true });
  });

  const first = await release('9.9.0');
  const { stdout: checksum } = await run('sha256sum', ['--check', `leetnet-9.9.0-offline-amd64.tar.gz.sha256`], { cwd: dist });
  assert.match(checksum, /OK/);
  await run('tar', ['-xzf', first, '-C', work]);

  const installed = await leetnet(['install', '--no-link'], {
    LEETNET_ADMIN_PASSWORD: password, LEETNET_PARTY_NAME: 'Northcon', LEETNET_WEB_PORT: String(port), LEETNET_FILES_SOURCE: files,
  });
  assert.match(installed, /Leetnet läuft/);
  assert.ok(!installed.includes(password));
  const settings = await readFile(join(folder, '.env'), 'utf8');
  assert.ok(!settings.includes(password));
  assert.equal((await stat(join(folder, '.env'))).mode & 0o777, 0o600);
  assert.equal(await title(), 'Northcon');
  await login();
  assert.equal(await compose(['ps', '--all', '-q', 'initialize']), '');

  const hash = () => sql("SELECT password_hash FROM accounts WHERE nickname = 'Admin'");
  const originalHash = await hash();
  assert.match(await leetnet(['install'], { LEETNET_ADMIN_PASSWORD: 'Anderes-Passwort' }), /bereits installiert/);
  assert.equal(await readFile(join(folder, '.env'), 'utf8'), settings);
  assert.equal(await hash(), originalHash);

  await inWeb('echo original > /var/lib/leetnet/files/marker');
  await leetnet(['backup']);
  const [backup] = await backups();
  assert.match(backup!, /^leetnet-9\.9\.0-\d{8}-\d{6}\.tar$/);
  assert.equal((await stat(join(folder, 'backups', backup!))).mode & 0o777, 0o600);
  assert.equal(await title(), 'Northcon');

  await sql("UPDATE installation SET party_name = 'Geändert'");
  await inWeb('echo changed > /var/lib/leetnet/files/marker && echo new > /var/lib/leetnet/files/later');
  await leetnet(['restore', join(folder, 'backups', backup!), '--yes']);
  assert.equal(await title(), 'Northcon');
  // The file added after the backup is gone; content/ and partial/ belong to the file storage.
  assert.equal(await inWeb('cat /var/lib/leetnet/files/marker; ls /var/lib/leetnet/files'), 'original\ncontent\nmarker\npartial');
  await login();
  assert.equal((await backups()).filter((name) => name.includes('before-restore')).length, 1);

  // A backup that cannot be restored puts the previous state back.
  const broken = join(work, 'broken');
  await mkdir(join(broken, 'files'), { recursive: true });
  await writeFile(join(broken, 'VERSION'), '9.9.0\n');
  await writeFile(join(broken, 'database.dump'), 'not a dump');
  await run('tar', ['-C', broken, '-cf', join(work, 'broken.tar'), 'VERSION', 'database.dump', 'files']);
  await assert.rejects(leetnet(['restore', join(work, 'broken.tar'), '--yes']), /vorherige Stand läuft wieder/);
  assert.equal(await title(), 'Northcon');
  assert.equal(await inWeb('cat /var/lib/leetnet/files/marker'), 'original');

  const second = await release('9.9.1');
  const updated = await leetnet(['update', second, '--yes']);
  assert.match(updated, /Aktualisiert auf 9\.9\.1/);
  assert.match(await leetnet(['status']), /Version: 9\.9\.1/);
  assert.equal(await title(), 'Northcon');
  assert.equal(await hash(), originalHash);
  assert.equal(await inWeb('cat /var/lib/leetnet/files/marker'), 'original');
  assert.equal((await backups()).filter((name) => name.includes('before-update')).length, 1);
  await assert.rejects(leetnet(['update', first, '--yes']), /ist älter als die installierte 9\.9\.1/);

  await leetnet(['stop']);
  await assert.rejects(fetch(origin));
  await leetnet(['start']);
  assert.equal(await title(), 'Northcon');
});
