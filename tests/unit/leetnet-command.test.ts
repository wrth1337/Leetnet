import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const password = 'Geheim-Passwort-42';

// An unpacked release folder, with stand-ins for docker, uname and ss that only record what they are asked.
function releaseFolder(t: TestContext, { version = '1.0.0' } = {}) {
  const base = mkdtempSync(join(tmpdir(), 'leetnet-command-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const folder = join(base, 'leetnet');
  const bin = join(base, 'bin');
  mkdirSync(folder);
  mkdirSync(bin);
  copyFileSync(join(root, 'release/leetnet'), join(folder, 'leetnet'));
  writeFileSync(join(folder, 'compose.yaml'), 'services:\n  web:\n    image: ghcr.io/wrth1337/leetnet-web:1.0.0\n');
  writeFileSync(join(folder, 'VERSION'), `${version}\n`);
  const log = join(base, 'docker.log');
  const stub = (name: string, body: string) => {
    writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  stub('docker', `printf '%s\\n' "$*" >> '${log}'
case "$*" in
  'compose version --short') echo 2.30.0 ;;
  info*--format*) echo / ;;
  volume\\ ls*) printf '%s' "\${STUB_VOLUMES:-}" ;;
  *' up -d '*) [[ -z \${STUB_UP_FAILS:-} ]] ;;
esac`);
  stub('uname', 'if [[ $1 == -m ]]; then echo "${STUB_ARCH:-x86_64}"; else echo Linux; fi');
  stub('ss', 'printf \'%s\' "${STUB_PORTS:-}"');

  const run = (args: string[], env: Record<string, string> = {}) => {
    const result = spawnSync('bash', [join(folder, 'leetnet'), ...args], {
      encoding: 'utf8',
      env: { PATH: `${bin}:/usr/sbin:/usr/bin:/sbin:/bin`, LANG: 'C.UTF-8', ...env } as unknown as NodeJS.ProcessEnv,
      input: '',
    });
    return { status: result.status, out: `${result.stdout}${result.stderr}` };
  };
  // Like `run`, at a terminal: script(1) gives the command a pseudo terminal and passes the answers on.
  const atTerminal = (args: string, answers: string[], env: Record<string, string> = {}) => {
    const result = spawnSync('script', ['-qec', `bash '${join(folder, 'leetnet')}' ${args}`, '/dev/null'], {
      encoding: 'utf8', timeout: 30_000,
      env: { PATH: `${bin}:/usr/sbin:/usr/bin:/sbin:/bin`, LANG: 'C.UTF-8', SHELL: '/bin/bash', ...env } as unknown as NodeJS.ProcessEnv,
      input: answers.map((answer) => `${answer}\n`).join(''),
    });
    return { status: result.status, out: `${result.stdout}${result.stderr}` };
  };
  return { base, folder, log, run, atTerminal, env: join(folder, '.env') };
}

test('The language follows the option, then LEETNET_LANG, then the system locale.', (t) => {
  const { run } = releaseFolder(t);
  assert.match(run(['--help'], { LANG: 'de_DE.UTF-8' }).out, /^Aufruf:/);
  assert.match(run(['--help']).out, /^Usage:/);
  assert.match(run(['--help'], { LANG: 'de_DE.UTF-8', LC_ALL: 'en_US.UTF-8' }).out, /^Usage:/);
  assert.match(run(['--help'], { LEETNET_LANG: 'de' }).out, /^Aufruf:/);
  assert.match(run(['--help', '--lang', 'en'], { LEETNET_LANG: 'de' }).out, /^Usage:/);
  const unknown = run(['--help', '--lang=fr']);
  assert.equal(unknown.status, 1);
  assert.match(unknown.out, /only de and en/);
});

test('A non-interactive installation without a password stops before anything is written.', (t) => {
  const { run, env, log } = releaseFolder(t);
  const result = run(['install'], { LANG: 'de_DE.UTF-8' });
  assert.equal(result.status, 1);
  assert.match(result.out, /Ohne Terminal muss LEETNET_ADMIN_PASSWORD gesetzt sein/);
  assert.equal(existsSync(env), false);
  assert.doesNotMatch(readFileSync(log, 'utf8'), / up | pull /);
});

test('Invalid values and an unsupported system are rejected with a message.', (t) => {
  const { run, env, base } = releaseFolder(t);
  const rejects = (variables: Record<string, string>, message: RegExp) => {
    const result = run(['install'], { LEETNET_ADMIN_PASSWORD: password, ...variables });
    assert.equal(result.status, 1, result.out);
    assert.match(result.out, message);
    assert.equal(existsSync(env), false);
  };
  rejects({ LEETNET_ADMIN_PASSWORD: 'kurz123' }, /8 to 128 characters/);
  rejects({ LEETNET_ADMIN_PASSWORD: 'x'.repeat(129) }, /8 to 128 characters/);
  rejects({ LEETNET_WEB_PORT: '70000' }, /Invalid port: 70000/);
  rejects({ LEETNET_WEB_PORT: 'abc' }, /Invalid port/);
  rejects({ STUB_PORTS: 'LISTEN 0 128 0.0.0.0:3000 0.0.0.0:*\n' }, /Port 3000 is already in use/);
  rejects({ LEETNET_PARTY_NAME: 'ä'.repeat(121) }, /1 to 120 characters/);
  rejects({ LEETNET_PARTY_NAME: '   ' }, /1 to 120 characters/);
  rejects({ LEETNET_FILES_SOURCE: 'relative/path' }, /absolute path/);
  const share = join(base, 'share');
  mkdirSync(join(share, 'photos'), { recursive: true });
  rejects({ LEETNET_FILES_SOURCE: share }, /already holds other data/);
  rejects({ STUB_ARCH: 'aarch64' }, /Only amd64/);
  rejects({ STUB_VOLUMES: 'leetnet_postgres_data\n' }, /already data of a Leetnet installation/);
});

test('An installation writes a private .env, never shows the password and is not repeated.', (t) => {
  const { run, env, log, folder, base } = releaseFolder(t);
  const files = join(base, 'nas files');
  const link = join(base, 'link');
  const result = run(['install', '--link'], {
    LEETNET_ADMIN_PASSWORD: password, LEETNET_WEB_PORT: '8080', LEETNET_FILES_SOURCE: files,
    LEETNET_PARTY_NAME: 'ColdOak LAN', LEETNET_LINK_PATH: link,
  });
  assert.equal(result.status, 0, result.out);
  assert.match(result.out, /http:\/\/[^ ]+:8080/);
  const settings = readFileSync(env, 'utf8');
  assert.equal(statSync(env).mode & 0o777, 0o600);
  assert.match(settings, /^LEETNET_DB_PASSWORD=[0-9a-f]{48}$/m);
  assert.match(settings, /^LEETNET_WEB_PORT=8080$/m);
  assert.match(settings, /^COMPOSE_PROJECT_NAME=leetnet$/m);
  assert.ok(settings.includes(`LEETNET_FILES_SOURCE='${files}'`));
  assert.ok(existsSync(files));
  for (const text of [settings, result.out, readFileSync(log, 'utf8')]) {
    assert.ok(!text.includes(password));
    assert.ok(!text.includes('ColdOak LAN'));
  }
  assert.equal(existsSync(join(folder, '.env.pending')), false);
  assert.equal(readlinkSync(link), join(folder, 'leetnet'));

  const again = run(['install'], { LEETNET_ADMIN_PASSWORD: 'Anderes-Passwort' });
  assert.equal(again.status, 0, again.out);
  assert.match(again.out, /already installed/);
  assert.equal(readFileSync(env, 'utf8'), settings);
});

test('At a terminal, install asks again after a wrong answer and offers defaults.', (t) => {
  const { atTerminal, env, base } = releaseFolder(t);
  const link = join(base, 'link');
  const result = atTerminal('install', [
    'kurz', password, 'anders-Passwort', password, password,
    'ColdOak LAN', 'abc', '', '', 'n',
  ], { LEETNET_LINK_PATH: link });
  assert.equal(result.status, 0, result.out);
  assert.match(result.out, /must have 8 to 128 characters/);
  assert.match(result.out, /do not match/);
  assert.match(result.out, /number from 1 to 65535/);
  assert.match(result.out, /Leetnet is running/);
  assert.match(readFileSync(env, 'utf8'), /^LEETNET_WEB_PORT=3000$/m);
  assert.equal(existsSync(link), false);
});

test('A foreign command of the same name stays; a failed start leaves no half installation.', (t) => {
  const first = releaseFolder(t);
  const link = join(first.base, 'link');
  writeFileSync(link, 'fremd');
  const linked = first.run(['install', '--link'], { LEETNET_ADMIN_PASSWORD: password, LEETNET_LINK_PATH: link });
  assert.equal(linked.status, 0, linked.out);
  assert.match(linked.out, /does not belong to this installation/);
  assert.equal(lstatSync(link).isSymbolicLink(), false);

  const second = releaseFolder(t);
  const failed = second.run(['install', '--no-link'], { LEETNET_ADMIN_PASSWORD: password, STUB_UP_FAILS: '1' });
  assert.equal(failed.status, 1);
  assert.match(failed.out, /did not start/);
  assert.equal(existsSync(second.env), false);
  assert.equal(existsSync(join(second.folder, '.env.pending')), false);
  assert.match(readFileSync(second.log, 'utf8'), /down --volumes/);
});

// A release archive of the given version in `base`.
function archive(base: string, version: string) {
  const folder = join(base, `release-${version}`, 'leetnet');
  mkdirSync(folder, { recursive: true });
  for (const [name, content] of [['VERSION', `${version}\n`], ['compose.yaml', 'services: {}\n'], ['leetnet', '#!/bin/sh\n']]) {
    writeFileSync(join(folder, name!), content!);
  }
  const path = join(base, `leetnet-${version}.tar.gz`);
  assert.equal(spawnSync('tar', ['-C', join(base, `release-${version}`), '-czf', path, 'leetnet']).status, 0);
  return path;
}

test('update accepts only a newer version and verifies a download.', (t) => {
  const { run, base, folder, env } = releaseFolder(t, { version: '1.10.0' });
  writeFileSync(env, 'LEETNET_DB_PASSWORD=x\n');
  const older = run(['update', archive(base, '1.9.0'), '--yes']);
  assert.equal(older.status, 1);
  assert.match(older.out, /older than the installed 1\.10\.0/);
  const same = run(['update', archive(base, '1.10.0'), '--yes']);
  assert.equal(same.status, 0, same.out);
  assert.match(same.out, /already installed/);
  const unconfirmed = run(['update', archive(base, '1.11.0')]);
  assert.equal(unconfirmed.status, 1);
  assert.match(unconfirmed.out, /--yes is required/);

  // The release API and its downloads as local files.
  const download = archive(base, '1.12.0');
  writeFileSync(`${download}.sha256`, `${'0'.repeat(64)}  leetnet-1.12.0.tar.gz\n`);
  mkdirSync(join(base, 'api/releases'), { recursive: true });
  writeFileSync(join(base, 'api/releases/latest'), JSON.stringify({
    tag_name: 'v1.12.0',
    assets: [{ browser_download_url: `file://${download}` }, { browser_download_url: `file://${download}.sha256` }],
  }));
  const tampered = run(['update', '--yes'], { LEETNET_RELEASE_API: `file://${join(base, 'api')}` });
  assert.equal(tampered.status, 1);
  assert.match(tampered.out, /checksum of the download is wrong/);
  assert.equal(readFileSync(join(folder, 'VERSION'), 'utf8'), '1.10.0\n');
  assert.equal(existsSync(join(folder, `.update`)), false);
});

test('restore rejects what is not a backup or is newer than the installation.', (t) => {
  const { run, base, env, log } = releaseFolder(t);
  writeFileSync(env, 'LEETNET_DB_PASSWORD=x\n');
  const content = join(base, 'content');
  mkdirSync(join(content, 'files'), { recursive: true });
  writeFileSync(join(content, 'VERSION'), '2.0.0\n');
  writeFileSync(join(content, 'database.dump'), 'dump');
  const backup = join(base, 'newer.tar');
  assert.equal(spawnSync('tar', ['-C', content, '-cf', backup, 'VERSION', 'database.dump', 'files']).status, 0);
  const newer = run(['restore', backup, '--yes']);
  assert.equal(newer.status, 1);
  assert.match(newer.out, /from version 2\.0\.0, installed is 1\.0\.0/);
  writeFileSync(join(base, 'text.tar'), 'kein Archiv');
  assert.match(run(['restore', join(base, 'text.tar'), '--yes']).out, /not a readable archive/);
  assert.doesNotMatch(existsSync(log) ? readFileSync(log, 'utf8') : '', /dropdb|compose .* stop/);
});
