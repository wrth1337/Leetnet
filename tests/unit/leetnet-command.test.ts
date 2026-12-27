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
  writeFileSync(join(folder, 'compose.yaml'),
    'services:\n  web:\n    image: ghcr.io/wrth1337/leetnet-web:1.0.0\n  proxy:\n    image: ghcr.io/wrth1337/leetnet-proxy:1.0.0\n');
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
  *pg_dump*) echo dump ;;
  *'--entrypoint tar web'*)
    content=$(mktemp -d) && mkdir "$content/files" && echo dump > "$content/database.dump" &&
      echo 1.0.0 > "$content/VERSION" && echo 2026-01-01 > "$content/CREATED" &&
      tar -C "$content" -cf - VERSION CREATED database.dump files && rm -rf "$content" ;;
  *' up -d '*)
    # Once: only the start of the whole stack, not that of the database alone.
    if [[ -n \${STUB_UP_FAILS_ONCE:-} && $* == *'--pull never' && ! -e \${STUB_UP_FAILS_ONCE} ]]; then : > "\${STUB_UP_FAILS_ONCE}"; exit 1; fi
    [[ -z \${STUB_UP_FAILS:-} ]] ;;
esac`);
  stub('uname', 'if [[ $1 == -m ]]; then echo "${STUB_ARCH:-x86_64}"; else echo Linux; fi');
  stub('ss', 'printf \'%s\' "${STUB_PORTS:-}"');
  stub('hostname', 'echo LanBox');
  // The server has one network card and the bridge of Docker.
  stub('ip', `[[ $* == *'scope global'* ]] || exit 0
printf '2: eth0    inet %s/24 scope global eth0\\n' "\${STUB_ADDRESS:-192.168.1.10}"
echo '3: docker0    inet 172.17.0.1/16 scope global docker0'`);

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
  rejects({ LEETNET_TIME_ZONE: 'Mars/Olympus' }, /is not a time zone/);
  rejects({ LEETNET_TIME_ZONE: '+01:00' }, /is not a time zone/);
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
    'ColdOak LAN', 'Mars/Olympus', 'Europe/Vienna', 'abc', '', '', '', 'n',
  ], { LEETNET_LINK_PATH: link });
  assert.equal(result.status, 0, result.out);
  assert.match(result.out, /must have 8 to 128 characters/);
  assert.match(result.out, /do not match/);
  assert.match(result.out, /Unknown time zone/);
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

test('rollback returns to the version before the last update that ran, and nowhere without one.', (t) => {
  const { run, base, folder, env } = releaseFolder(t);
  writeFileSync(env, 'LEETNET_DB_PASSWORD=x\n');
  const read = (name: string) => readFileSync(join(folder, name), 'utf8');
  const script = read('leetnet');
  const nothing = run(['rollback', '--yes']);
  assert.equal(nothing.status, 1);
  assert.match(nothing.out, /no state from before an update/);

  const failed = run(['update', archive(base, '1.1.0'), '--yes'], { STUB_UP_FAILS_ONCE: join(base, 'first') });
  assert.equal(failed.status, 1);
  assert.match(failed.out, /leetnet rollback/);
  assert.equal(read('VERSION'), '1.1.0\n');
  // The script of the new release has taken the place of this one; a real release brings the command.
  writeFileSync(join(folder, 'leetnet'), script);
  // A second update before any version ran keeps the point from before the first one.
  assert.equal(run(['update', archive(base, '1.2.0'), '--yes'], { STUB_UP_FAILS_ONCE: join(base, 'second') }).status, 1);
  writeFileSync(join(folder, 'leetnet'), script);
  assert.equal(read('.rollback/VERSION'), '1.0.0\n');

  const unconfirmed = run(['rollback']);
  assert.equal(unconfirmed.status, 1);
  assert.equal(read('VERSION'), '1.2.0\n');
  const back = run(['rollback', '--yes']);
  assert.equal(back.status, 0, back.out);
  assert.equal(read('VERSION'), '1.0.0\n');
  assert.match(read('compose.yaml'), /leetnet-web:1\.0\.0/);
  assert.equal(existsSync(join(folder, '.rollback')), false);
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

const setting = (file: string, name: string) => readFileSync(file, 'utf8').match(new RegExp(`^${name}=(.*)$`, 'm'))?.[1];
const httpsSettings = ['COMPOSE_PROFILES', 'LEETNET_HTTPS', 'LEETNET_HTTPS_PORT', 'LEETNET_HTTPS_BIND_ADDRESS', 'LEETNET_HTTPS_NAMES'];

test('install switches HTTPS on when asked to: the proxy takes the port, the web app stays local.', (t) => {
  const { run, env, log } = releaseFolder(t);
  const result = run(['install', '--no-link'], {
    LEETNET_ADMIN_PASSWORD: password, LEETNET_WEB_PORT: '8080', LEETNET_HTTPS: 'on', LEETNET_HTTPS_EXTRA_NAMES: 'party.lan 10.0.0.9',
  });
  assert.equal(result.status, 0, result.out);
  assert.match(result.out, /https:\/\/[^ ]+:8080\/https/);
  assert.equal(setting(env, 'COMPOSE_PROFILES'), 'https');
  assert.equal(setting(env, 'LEETNET_HTTPS'), 'on');
  assert.equal(setting(env, 'LEETNET_HTTPS_PORT'), '8080');
  assert.equal(setting(env, 'LEETNET_WEB_PORT'), '0');
  assert.equal(setting(env, 'LEETNET_WEB_BIND_ADDRESS'), '127.0.0.1');
  assert.equal(setting(env, 'LEETNET_HTTPS_NAMES'), 'lanbox,lanbox.local,192.168.1.10,party.lan,10.0.0.9');
  assert.equal(statSync(env).mode & 0o777, 0o600);
  assert.match(readFileSync(log, 'utf8'), /--profile https up -d/);

  const asked = releaseFolder(t);
  const answered = asked.atTerminal('install --no-link', [password, password, '', '', '', 'j', '']);
  assert.equal(answered.status, 0, answered.out);
  assert.match(answered.out, /Switch on HTTPS\?/);
  assert.equal(setting(asked.env, 'LEETNET_HTTPS'), 'on');

  const invalid = releaseFolder(t);
  assert.match(invalid.run(['install'], { LEETNET_ADMIN_PASSWORD: password, LEETNET_HTTPS: 'yes' }).out, /only on and off/);
  assert.equal(existsSync(invalid.env), false);
});

test('https on and off switch over on the same port, and start takes up a new address.', (t) => {
  const { run, env, log } = releaseFolder(t);
  writeFileSync(env, 'LEETNET_DB_PASSWORD=x\nLEETNET_WEB_PORT=8080\nLEETNET_WEB_BIND_ADDRESS=192.168.1.10\n');
  const on = run(['https', 'on']);
  assert.equal(on.status, 0, on.out);
  // Sessions from before would travel over plain HTTP.
  assert.match(readFileSync(log, 'utf8'), /stop web[\s\S]*DELETE FROM sessions[\s\S]* up -d/);
  assert.match(on.out, /signs in once more/);
  assert.equal(setting(env, 'LEETNET_HTTPS_PORT'), '8080');
  assert.equal(setting(env, 'LEETNET_HTTPS_BIND_ADDRESS'), '192.168.1.10');
  assert.equal(setting(env, 'LEETNET_WEB_BIND_ADDRESS'), '127.0.0.1');
  assert.match(run(['https', 'on']).out, /already on/);

  assert.equal(run(['start'], { STUB_ADDRESS: '10.0.0.7' }).status, 0);
  assert.equal(setting(env, 'LEETNET_HTTPS_NAMES'), 'lanbox,lanbox.local,10.0.0.7');

  writeFileSync(log, '');
  const off = run(['https', 'off']);
  assert.equal(off.status, 0, off.out);
  assert.match(off.out, /http:\/\/[^ ]+:8080/);
  assert.equal(setting(env, 'LEETNET_WEB_PORT'), '8080');
  assert.equal(setting(env, 'LEETNET_WEB_BIND_ADDRESS'), '192.168.1.10');
  assert.equal(setting(env, 'LEETNET_DB_PASSWORD'), 'x');
  for (const name of httpsSettings) assert.equal(setting(env, name), undefined, name);
  // The proxy goes first, so that the port is free.
  assert.match(readFileSync(log, 'utf8'), /rm -sf proxy[\s\S]* up -d/);
  assert.match(run(['https', 'off']).out, /already off/);
  assert.match(run(['https']).out, /leetnet https on or leetnet https off/);
});

test('A switch that does not start puts the previous settings back.', (t) => {
  const { run, env, base } = releaseFolder(t);
  const before = 'LEETNET_DB_PASSWORD=x\nLEETNET_WEB_PORT=8080\n';
  writeFileSync(env, before);
  const result = run(['https', 'on'], { STUB_UP_FAILS_ONCE: join(base, 'failed') });
  assert.equal(result.status, 1, result.out);
  assert.match(result.out, /previous settings are running again/);
  assert.equal(readFileSync(env, 'utf8'), before);
  assert.equal(existsSync(`${env}.previous`), false);
  assert.equal(existsSync(`${env}.next`), false);
});

test('https on keeps port and address set under the names from before the rename.', (t) => {
  const { run, env } = releaseFolder(t);
  writeFileSync(env, 'LEETNET_DB_PASSWORD=x\nLANTERN_WEB_PORT=8080\nLANTERN_WEB_BIND_ADDRESS=192.168.1.10\n');
  const result = run(['https', 'on']);
  assert.equal(result.status, 0, result.out);
  assert.equal(setting(env, 'LEETNET_HTTPS_PORT'), '8080');
  assert.equal(setting(env, 'LEETNET_HTTPS_BIND_ADDRESS'), '192.168.1.10');
});
