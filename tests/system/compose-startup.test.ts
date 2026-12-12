import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmod, cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { isolatedInstallation, root } from '../fixtures/installation';

const run = promisify(execFile);

test('Der Compose-Webdienst ist auf den Hostschnittstellen erreichbar.', async (t) => {
  const installation = isolatedInstallation(t, { webBindAddress: '0.0.0.0' });
  await installation.build();
  await installation.buildWeb();
  const origin = await installation.startWeb();
  const address = (await installation.compose(['port', 'web', '3000'])).stdout.trim();
  assert.match(address, /^0\.0\.0\.0:\d+$/);
  const homepage = await fetch(origin);
  assert.equal(homepage.status, 200);
  assert.match(await homepage.text(), /<title>Leetnet<\/title>/);
});

test('Eine fehlerhafte Migration verhindert den Start der Webapp.', async (t) => {
  const migrationsDirectory = await mkdtemp(`${root}.leetnet-invalid-migrations.`);
  await chmod(migrationsDirectory, 0o755);
  const installation = isolatedInstallation(t, { migrationsDirectory, isolatedNetwork: true });
  t.after(() => rm(migrationsDirectory, { recursive: true, force: true }));
  await cp(`${root}db/migrations`, migrationsDirectory, { recursive: true });
  await writeFile(`${migrationsDirectory}/V999__intentional_failure.sql`, 'THIS IS NOT VALID SQL;\n');
  await installation.build();
  await installation.buildWeb();

  await assert.rejects(installation.compose(['up', '--pull', 'never', '--no-build', '-d', 'web']));
  const logs = (await installation.compose(['logs', '--no-color', 'flyway'])).stdout;
  assert.match(logs, /V999__intentional_failure\.sql/);
  assert.match(logs, /syntax error/i);
  const running = (await installation.compose(['ps', '--status', 'running', '--services'])).stdout.split('\n');
  assert.ok(!running.includes('web'));
  const webId = (await installation.compose(['ps', '--all', '-q', 'web'])).stdout.trim();
  if (webId) {
    const state = JSON.parse((await run('docker', ['inspect', webId, '--format', '{{json .State}}'])).stdout) as { Running: boolean; StartedAt: string };
    assert.equal(state.Running, false);
    assert.equal(state.StartedAt, '0001-01-01T00:00:00Z');
  }
});

test('Vorbereitete Images starten isoliert und erhalten Konto, Mitgliedschaft und LAN-Namen nach einem Neustart.', async (t) => {
  const migrationsDirectory = await mkdtemp(`${root}.leetnet-upgrade-migrations.`);
  await chmod(migrationsDirectory, 0o755);
  const installation = isolatedInstallation(t, { migrationsDirectory, isolatedNetwork: true });
  t.after(() => rm(migrationsDirectory, { recursive: true, force: true }));
  await cp(`${root}db/migrations`, migrationsDirectory, { recursive: true });
  await installation.build();
  await installation.buildWeb();
  let origin = await installation.startWeb();
  const network = await run('docker', ['network', 'inspect', `${installation.project}_default`, '--format', '{{.Internal}}']);
  assert.equal(network.stdout.trim(), 'true');
  const webId = (await installation.compose(['ps', '-q', 'web'])).stdout.trim();
  const networks = await run('docker', ['inspect', webId, '--format', '{{json .NetworkSettings.Networks}}']);
  assert.deepEqual(Object.keys(JSON.parse(networks.stdout)), [`${installation.project}_default`]);

  const login = async () => {
    const response = await fetch(`${origin}/login`, {
      method: 'POST', headers: { Origin: origin },
      body: new URLSearchParams({ nickname: 'Admin', password: 'Startpasswort-123' }), redirect: 'manual',
    });
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/account');
    const cookie = response.headers.get('set-cookie');
    assert.ok(cookie);
    return cookie.split(';', 1)[0]!;
  };
  const cookie = await login();
  const changed = await fetch(`${origin}/admin/api/party-name`, {
    method: 'POST', headers: { Origin: origin, Cookie: cookie },
    body: new URLSearchParams({ partyName: 'Northcon' }), redirect: 'manual',
  });
  assert.equal(changed.status, 303);
  assert.equal(changed.headers.get('location'), '/admin/settings?party=saved#party-settings');
  const installationState = () => installation.sql("SELECT a.id || ':' || g.id || ':' || i.party_name FROM installation i JOIN accounts a ON a.id = i.initial_admin_id JOIN groups g ON g.id = i.participant_group_id JOIN group_memberships m ON m.account_id = a.id AND m.group_id = g.id WHERE a.nickname = 'Admin' AND g.name = 'Teilnehmer'");
  const state = await installationState();
  assert.match(state, /^\d+:\d+:Northcon$/);

  await installation.compose(['down', '--remove-orphans']);
  origin = await installation.startWeb();
  const afterRestart = await installationState();
  assert.equal(afterRestart, state);
  const homepage = await fetch(origin);
  assert.match(await homepage.text(), /<title>Northcon<\/title>/);
  const newCookie = await login();
  const account = await fetch(`${origin}/account`, { headers: { Cookie: newCookie } });
  assert.equal(account.status, 200);
  assert.match(await account.text(), /Teilnehmer/);

  await installation.compose(['stop', 'web']);
  await writeFile(`${migrationsDirectory}/V999__intentional_failure.sql`, 'THIS IS NOT VALID SQL;\n');
  await assert.rejects(installation.compose(['up', '--pull', 'never', '--no-build', '-d', 'web']));
  const logs = (await installation.compose(['logs', '--no-color', 'flyway'])).stdout;
  assert.match(logs, /V999__intentional_failure\.sql/);
  const running = (await installation.compose(['ps', '--status', 'running', '--services'])).stdout.split('\n');
  assert.ok(!running.includes('web'));
});
