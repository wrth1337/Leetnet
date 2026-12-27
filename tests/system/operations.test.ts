import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { promisify } from 'node:util';
import { isolatedInstallation } from '../fixtures/installation';

const run = promisify(execFile);

async function until<T>(what: string, probe: () => Promise<T | undefined>, seconds = 120): Promise<T> {
  const deadline = Date.now() + seconds * 1000;
  while (Date.now() < deadline) {
    const found = await probe();
    if (found !== undefined) return found;
    await setTimeout(500);
  }
  throw new Error(`Timed out: ${what}`);
}

async function temporaryDirectory(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), 'leetnet-backups-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

test('Backups appear on schedule, old automatic ones go, and each one holds database and files.', async (t) => {
  const backupDirectory = await temporaryDirectory(t);
  const installation = isolatedInstallation(t, { backupDirectory, backupInterval: '5s', backupKeep: 2 });
  // A backup made by hand stays, however many automatic ones follow.
  await writeFile(join(backupDirectory, 'leetnet-0.0.0-20200101-000000.tar'), 'by hand');
  await installation.build();
  await installation.startWeb();
  await installation.compose(['exec', '-T', 'web', 'sh', '-c',
    'cd /var/lib/leetnet/files && echo content > content/marker && echo unfinished > partial/marker']);

  const automatic = async () => (await readdir(backupDirectory)).filter((name) => name.endsWith('-auto.tar')).sort();
  const seen = new Set<string>();
  // Three different ones, so that the first has been removed again.
  await until('three automatic backups', async () => {
    for (const name of await automatic()) seen.add(name);
    return seen.size >= 3 ? true : undefined;
  });
  const kept = await until('two backups are kept', async () => {
    const names = await automatic();
    return names.length === 2 ? names : undefined;
  });
  assert.ok((await readdir(backupDirectory)).includes('leetnet-0.0.0-20200101-000000.tar'));

  // Each of them is in the log of administrative actions, without an actor.
  const newestName = kept[1]!;
  const entry = await until('the entry of the newest backup', async () => (await installation.sql(
    `SELECT count(*), min(actor_name) IS NULL, min(target_kind), min(details::text), min(summary) FROM admin_events
     WHERE action = 'backup.created' AND target_name = '${newestName}' HAVING count(*) > 0`,
  )) || undefined);
  assert.equal(entry, `1|t|backup|{"automatic": true}|Created the backup "${newestName}"`);

  const newest = join(backupDirectory, newestName);
  // Owned by whoever owns the folder, and private.
  const file = await stat(newest);
  assert.equal(file.uid, (await stat(backupDirectory)).uid);
  assert.equal(file.mode & 0o777, 0o600);
  const listing = (await run('tar', ['-tf', newest])).stdout.split('\n');
  for (const entry of ['VERSION', 'CREATED', 'database.dump', 'files/', 'files/content/marker']) assert.ok(listing.includes(entry), entry);
  assert.ok(!listing.includes('files/partial/marker'));
});

test('A hanging web process is reported as unhealthy.', async (t) => {
  const installation = isolatedInstallation(t);
  await installation.build();
  await installation.startWeb();
  const id = (await installation.compose(['ps', '-q', 'web'])).stdout.trim();
  const health = async () => (await run('docker', ['inspect', id, '--format', '{{.State.Health.Status}}'])).stdout.trim();
  await until('healthy', async () => await health() === 'healthy' ? true : undefined);

  await run('docker', ['kill', '--signal', 'STOP', id]);
  t.after(() => run('docker', ['kill', '--signal', 'CONT', id]).catch(() => undefined));
  await until('unhealthy', async () => await health() === 'unhealthy' ? true : undefined);

  // Every service limits its log.
  const logging = (await run('docker', ['inspect', id, '--format', '{{json .HostConfig.LogConfig}}'])).stdout;
  assert.deepEqual(JSON.parse(logging), { Type: 'json-file', Config: { 'max-file': '3', 'max-size': '10m' } });
});
