import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { promisify } from 'node:util';
import { root } from '../fixtures/installation';

const run = promisify(execFile);
const password = 'Startpasswort-123';
// Stays between runs, so that only the first one needs the download.
const hostImage = 'leetnet-test-install-host:latest';

// Paths inside the fresh computer.
const media = '/media/usb';
const folder = '/opt/leetnet';
const files = '/srv/leetnet-files';
const origin = 'http://127.0.0.1:8080';

test('The offline release installs, backs up, restores and updates on a fresh computer without internet.', async (t) => {
  // Everything carries the run prefix, so that the test runner can remove what an aborted test leaves behind.
  const runId = process.env.LEETNET_TEST_RUN ?? `leetnet-test-run-${process.pid}-adhoc`;
  const project = `${runId}-${randomBytes(4).toString('hex')}`;
  const prefix = `${project}-release`;
  const computer = `${project}-host`;
  const dist = await mkdtemp(join(tmpdir(), 'leetnet-release-'));
  const images = (version: string) => ['web', 'migrate', 'proxy'].map((name) => `${prefix}/leetnet-${name}:${version}`);
  const docker = async (args: string[]) => (await run('docker', args, { maxBuffer: 64 * 1024 * 1024 })).stdout.trim();

  t.after(async () => {
    await docker(['rm', '--force', '--volumes', computer]).catch(() => undefined);
    await docker(['image', 'rm', ...images('9.9.0'), ...images('9.9.1'), ...images('9.9.2')]).catch(() => undefined);
    await rm(dist, { recursive: true, force: true });
  });

  const release = async (version: string) => {
    await run('bash', ['scripts/release.sh', version], {
      cwd: root, maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, LEETNET_IMAGE_PREFIX: prefix, LEETNET_DIST_DIR: dist },
    });
    return `${media}/leetnet-${version}-offline-amd64.tar.gz`;
  };
  // The release 9.9.2 is 9.9.1 with two more migrations: one that changes data, then one that fails.
  const brokenRelease = async () => {
    const work = join(dist, 'broken');
    await run('mkdir', ['-p', work]);
    await run('tar', ['-xzf', join(dist, 'leetnet-9.9.1-offline-amd64.tar.gz'), '-C', work]);
    const folder = join(work, 'leetnet');
    const [web, migrate, proxy] = images('9.9.2');
    await docker(['tag', images('9.9.1')[0]!, web!]);
    await docker(['tag', images('9.9.1')[2]!, proxy!]);
    await writeFile(join(work, 'V998__change.sql'),
      "ALTER TABLE installation ADD COLUMN broken_marker text;\nUPDATE installation SET party_name = 'Migriert';\n");
    await writeFile(join(work, 'V999__broken.sql'), 'SELECT 1 / 0;\n');
    await writeFile(join(work, 'Dockerfile'), `FROM ${images('9.9.1')[1]}\nCOPY V998__change.sql V999__broken.sql /flyway/sql/\n`);
    await docker(['build', '--tag', migrate!, work]);
    await run('sed', ['-i', 's/9\\.9\\.1/9.9.2/g', join(folder, 'compose.yaml'), join(folder, 'VERSION')]);
    const database = (await run('sed', ['-n', 's/^ *image: *\\(postgres:.*\\)$/\\1/p', join(folder, 'compose.yaml')])).stdout.split('\n')[0]!;
    await docker(['save', '--output', join(folder, 'images.tar'), web!, migrate!, proxy!, database]);
    await run('tar', ['-C', work, '-czf', join(dist, 'leetnet-9.9.2-offline-amd64.tar.gz'), 'leetnet']);
    return `${media}/leetnet-9.9.2-offline-amd64.tar.gz`;
  };
  // A command on the fresh computer, as an organizer with a German system would type it.
  const exec = (args: string[], variables: Record<string, string> = {}) => run('docker', [
    'exec', ...Object.entries({ LANG: 'de_DE.UTF-8', ...variables }).flatMap(([name, value]) => ['--env', `${name}=${value}`]),
    computer, ...args,
  ], { maxBuffer: 16 * 1024 * 1024 });
  const shell = async (script: string) => (await exec(['bash', '-euo', 'pipefail', '-c', script])).stdout.trim();
  const leetnet = async (args: string[], variables: Record<string, string> = {}) => {
    const { stdout, stderr } = await exec([`${folder}/leetnet`, ...args], variables);
    return stdout + stderr;
  };
  const compose = async (args: string[]) => (await exec([
    'docker', 'compose', '--project-directory', folder, '-f', `${folder}/compose.yaml`, '--env-file', `${folder}/.env`, ...args,
  ])).stdout.trim();
  const sql = (statement: string) => compose(['exec', '-T', 'db', 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'lantern', '-d', 'lantern', '-Atqc', statement]);
  const inWeb = (command: string) => compose(['exec', '-T', 'web', 'sh', '-c', command]);
  const login = async () => {
    const answer = await exec([
      'curl', '-sS', '-o', '/dev/null', '-w', '%{http_code} %header{location}', '-H', `Origin: ${origin}`,
      '--data-urlencode', 'nickname=Admin', '--data-urlencode', `password=${password}`, `${origin}/login`,
    ]);
    assert.equal(answer.stdout, '303 /account');
  };
  const page = async () => (await exec(['curl', '-sSf', origin])).stdout;
  const title = async () => (await page()).match(/<title>([^<]*)<\/title>/)?.[1];
  // Without those the stack writes by itself on its schedule.
  const backups = async () => (await shell(`ls ${folder}/backups`)).split('\n').filter((name) => !name.endsWith('-auto.tar')).sort();

  const first = await release('9.9.0');

  await docker(['build', '--tag', hostImage, join(root, 'tests/fixtures/install-host')]);
  // The archives arrive as on a USB stick: there is no network, not even to the computer that runs the test.
  await docker([
    'run', '--detach', '--name', computer, '--privileged', '--network', 'none',
    '--label', `com.docker.compose.project=${project}`, '--volume', `${dist}:${media}:ro`, hostImage,
  ]);
  for (let attempt = 0; ; attempt += 1) {
    try {
      await exec(['docker', 'info']);
      break;
    } catch (error) {
      if (attempt === 60) throw new Error(`The inner Docker did not start:\n${(await run('docker', ['logs', '--tail', '50', computer])).stderr}`, { cause: error });
      await setTimeout(1000);
    }
  }
  assert.equal(await shell('ls /sys/class/net'), 'docker0\nlo');
  assert.equal(await shell('docker image ls --quiet'), '');

  assert.match(await shell(`cd ${media} && sha256sum --check leetnet-9.9.0-offline-amd64.tar.gz.sha256`), /OK/);
  await shell(`tar -xzf ${first} -C /opt`);

  const installed = await leetnet(['install', '--no-link'], {
    LEETNET_ADMIN_PASSWORD: password, LEETNET_PARTY_NAME: 'ColdOak LAN', LEETNET_WEB_PORT: '8080', LEETNET_FILES_SOURCE: files,
  });
  assert.match(installed, /Leetnet läuft/);
  assert.ok(!installed.includes(password));
  const settings = await shell(`cat ${folder}/.env`);
  assert.ok(!settings.includes(password));
  assert.equal(await shell(`stat -c %a ${folder}/.env`), '600');
  assert.equal(await title(), 'ColdOak LAN');
  await login();
  assert.equal(await compose(['ps', '--all', '-q', 'initialize']), '');

  const hash = () => sql("SELECT password_hash FROM accounts WHERE nickname = 'Admin'");
  const originalHash = await hash();
  assert.match(await leetnet(['install'], { LEETNET_ADMIN_PASSWORD: 'Anderes-Passwort' }), /bereits installiert/);
  assert.equal(await shell(`cat ${folder}/.env`), settings);
  assert.equal(await hash(), originalHash);

  // The first automatic backup follows the start; it belongs to the organizer like one made by hand.
  const automatic = await shell(`for i in $(seq 60); do ls ${folder}/backups/*-auto.tar 2>/dev/null && break; sleep 1; done`);
  assert.match(automatic, /leetnet-9\.9\.0-\d{8}-\d{6}-auto\.tar$/);
  assert.equal(await shell(`stat -c %a ${automatic}`), '600');
  await sql("UPDATE installation SET party_name = 'Geändert'");
  await leetnet(['restore', automatic, '--yes']);
  assert.equal(await title(), 'ColdOak LAN');
  // The entry is in the restored database.
  const events = (action: string) => sql(`SELECT summary FROM admin_events WHERE action = '${action}' AND details->>'automatic' IS DISTINCT FROM 'true'`);
  const nameOf = (path: string) => path.split('/').at(-1)!;
  assert.equal(await events('backup.restored'), `Restored the backup "${nameOf(automatic)}"`);
  await shell(`rm ${folder}/backups/*-before-restore.tar`);
  assert.match(await compose(['ps', '--status', 'running', '--services']), /^backup$/m);

  await inWeb('echo original > /var/lib/leetnet/files/marker');
  await leetnet(['backup']);
  const [backup] = await backups();
  assert.match(backup!, /^leetnet-9\.9\.0-\d{8}-\d{6}\.tar$/);
  assert.equal(await shell(`stat -c %a ${folder}/backups/${backup}`), '600');
  assert.equal(await events('backup.created'), `Created the backup "${backup}"`);
  assert.equal(await title(), 'ColdOak LAN');

  await sql("UPDATE installation SET party_name = 'Geändert'");
  await inWeb('echo changed > /var/lib/leetnet/files/marker && echo new > /var/lib/leetnet/files/later');
  await leetnet(['restore', `${folder}/backups/${backup}`, '--yes']);
  assert.equal(await title(), 'ColdOak LAN');
  // The file added after the backup is gone; content/ and partial/ belong to the file storage.
  assert.equal(await inWeb('cat /var/lib/leetnet/files/marker; ls /var/lib/leetnet/files'), 'original\ncontent\nmarker\npartial');
  await login();
  assert.equal((await backups()).filter((name) => name.includes('before-restore')).length, 1);

  // A backup that cannot be restored puts the previous state back.
  await shell(`mkdir -p /tmp/broken/files && cd /tmp/broken && echo 9.9.0 > VERSION && echo 'not a dump' > database.dump &&
    tar -cf /tmp/broken.tar VERSION database.dump files`);
  await assert.rejects(leetnet(['restore', '/tmp/broken.tar', '--yes']), /vorherige Stand läuft wieder/);
  assert.equal(await title(), 'ColdOak LAN');
  assert.equal(await inWeb('cat /var/lib/leetnet/files/marker'), 'original');

  // Without internet, only an archive can bring a new version.
  await assert.rejects(leetnet(['update', '--yes']), /ohne Internet: leetnet update <Archiv>/);
  const second = await release('9.9.1');
  const updated = await leetnet(['update', second, '--yes']);
  assert.match(updated, /Aktualisiert auf 9\.9\.1/);
  assert.match(await leetnet(['status']), /Version: 9\.9\.1/);
  assert.equal(await title(), 'ColdOak LAN');
  await login();
  assert.equal(await hash(), originalHash);
  assert.equal(await inWeb('cat /var/lib/leetnet/files/marker'), 'original');
  assert.equal((await backups()).filter((name) => name.includes('before-update')).length, 1);
  await assert.rejects(leetnet(['update', first, '--yes']), /ist älter als die installierte 9\.9\.1/);

  // A new version whose migration fails: the web app stays stopped, and one command returns to 9.9.1.
  const third = await brokenRelease();
  await inWeb('echo before-update > /var/lib/leetnet/files/marker');
  await assert.rejects(leetnet(['update', third, '--yes']), /leetnet rollback/);
  await assert.rejects(page());
  assert.equal(await sql('SELECT party_name FROM installation'), 'Migriert');
  // Trying the same version again changes nothing about the way back.
  assert.match(await leetnet(['update', third, '--yes']), /bereits installiert/);
  const rolledBack = await leetnet(['rollback', '--yes']);
  assert.match(rolledBack, /Version 9\.9\.1 läuft wieder/);
  assert.match(await leetnet(['status']), /Version: 9\.9\.1/);
  assert.equal(await title(), 'ColdOak LAN');
  await login();
  assert.equal(await inWeb('cat /var/lib/leetnet/files/marker'), 'before-update');
  assert.equal(await sql("SELECT count(*) FROM information_schema.columns WHERE column_name = 'broken_marker'"), '0');
  assert.equal(await sql('SELECT count(*) FROM flyway_schema_history WHERE NOT success'), '0');
  assert.match(await compose(['ps', '--status', 'running', '--services']), /^backup$/m);
  assert.equal((await backups()).filter((name) => name.includes('before-rollback')).length, 1);
  await assert.rejects(leetnet(['rollback', '--yes']), /keinen Stand vor einem Update/);

  await leetnet(['stop']);
  await assert.rejects(page());
  await leetnet(['start']);
  assert.equal(await title(), 'ColdOak LAN');

  // The image of the proxy came with the offline archive, so HTTPS can be switched on without internet.
  assert.notEqual(await sql('SELECT count(*) FROM sessions'), '0');
  const switched = await leetnet(['https', 'on']);
  assert.match(switched, /HTTPS ist eingeschaltet/);
  assert.equal(await sql('SELECT count(*) FROM sessions'), '0');
  const secure = 'https://localhost:8080';
  const curl = async (args: string[]) => (await exec(['curl', '-sS', ...args])).stdout;
  const certificate = await curl(['--insecure', `${secure}/leetnet-root.crt`]);
  await shell(`cat > /tmp/root.crt <<'EOF'\n${certificate}\nEOF`);
  assert.match(await curl(['--fail', '--cacert', '/tmp/root.crt', secure]), /<title>ColdOak LAN<\/title>/);
  assert.equal(await curl(['-o', '/dev/null', '-w', '%{http_code} %header{location}', origin]), '307 https://127.0.0.1:8080/');
  assert.match(await leetnet(['status']), /HTTPS: an, Fingerabdruck des Stammzertifikats \(SHA-256\): ([0-9A-F]{2}:){31}[0-9A-F]{2}/);
  // A backup still works with the proxy running.
  assert.match(await leetnet(['backup']), /Sicherung:/);

  assert.match(await leetnet(['https', 'off']), /HTTPS ist ausgeschaltet/);
  assert.equal(await title(), 'ColdOak LAN');
  assert.doesNotMatch(await shell(`cat ${folder}/.env`), /HTTPS|COMPOSE_PROFILES/);
  await login();
});
