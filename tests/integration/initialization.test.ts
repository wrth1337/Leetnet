import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { hashPassword, verifyPassword } from '../../src/server/accounts/password';
import { isolatedInstallation } from '../fixtures/installation';

const run = promisify(execFile);

test('Compose initialization is repeatable and preserves a changed admin password.', async (t) => {
  const installation = isolatedInstallation(t);
  await installation.build();
  await installation.compose(['up', '-d', 'initialize']);
  await installation.compose(['wait', 'initialize']);
  const { stdout: containerId } = await installation.compose(['ps', '--all', '-q', 'initialize']);
  assert.ok(containerId.trim());
  const { stdout: exitCode } = await run('docker', ['inspect', '--format', '{{.State.ExitCode}}', containerId.trim()]);
  assert.equal(exitCode.trim(), '0');

  assert.equal(await installation.sql('SELECT count(*) FROM group_memberships m JOIN installation i ON i.admin_group_id = m.group_id'), '1');
  assert.equal(await installation.sql("SELECT string_agg(name, ',' ORDER BY name) FROM groups"), 'Admin,Teilnehmer');
  assert.equal(await installation.sql('SELECT count(*) FROM group_memberships'), '2');
  // The built-in admin belongs to both default groups.
  assert.equal(await installation.sql("SELECT count(*) FROM installation i JOIN accounts a ON a.id = i.initial_admin_id JOIN groups g ON g.id IN (i.participant_group_id, i.admin_group_id) JOIN group_memberships m ON m.account_id = a.id AND m.group_id = g.id WHERE a.nickname = 'Admin' AND a.status = 'active'"), '2');
  // PostgreSQL keeps the built-in admin in the admin group.
  await assert.rejects(installation.sql('DELETE FROM group_memberships m USING installation i WHERE m.account_id = i.initial_admin_id AND m.group_id = i.admin_group_id'));
  await assert.rejects(installation.sql('INSERT INTO installation (initial_admin_id, participant_group_id) SELECT initial_admin_id, participant_group_id FROM installation'));

  const originalHash = await installation.sql("SELECT password_hash FROM accounts WHERE nickname = 'Admin'");
  assert.notEqual(originalHash, 'Startpasswort-123');
  assert.equal(await verifyPassword('Startpasswort-123', originalHash), true);
  assert.equal(await verifyPassword('falsch', originalHash), false);

  const changedHash = await hashPassword('Geändert-456');
  await installation.sql(`UPDATE accounts SET password_hash = '${changedHash}' WHERE nickname = 'Admin'`);
  await installation.compose(['run', '--rm', 'initialize'], { LEETNET_ADMIN_PASSWORD: 'Anderes-Startpasswort' });
  const savedHash = await installation.sql("SELECT password_hash FROM accounts WHERE nickname = 'Admin'");
  assert.equal(savedHash, changedHash);
  assert.equal(await verifyPassword('Geändert-456', savedHash), true);
  assert.equal(await verifyPassword('Startpasswort-123', savedHash), false);
  await installation.compose(['run', '--rm', 'initialize'], { LEETNET_ADMIN_PASSWORD: '' });
  assert.equal(await installation.sql("SELECT password_hash FROM accounts WHERE nickname = 'Admin'"), changedHash);
  assert.equal(await installation.sql('SELECT count(*) FROM accounts'), '1');
  assert.equal(await installation.sql('SELECT count(*) FROM groups'), '2');
  assert.equal(await installation.sql('SELECT count(*) FROM group_memberships'), '2');
});

test('Initialization takes over existing default groups and preserves their memberships.', async (t) => {
  const installation = isolatedInstallation(t);
  await installation.migrate();
  await installation.sql("INSERT INTO groups (name) VALUES ('admin'); INSERT INTO groups (name) VALUES ('Teilnehmer'); INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Bestehend', 'Vorhanden', 'Konto', 'alter-hash'); INSERT INTO group_memberships (account_id, group_id) SELECT a.id, g.id FROM accounts a CROSS JOIN groups g WHERE a.nickname = 'Bestehend' AND g.name = 'Teilnehmer'");
  await installation.compose(['run', '--no-deps', '--rm', 'initialize'], { LEETNET_TIME_ZONE: 'Europe/Vienna' });
  assert.equal(await installation.sql('SELECT time_zone FROM installation'), 'Europe/Vienna');
  assert.equal(await installation.sql("SELECT count(*) FROM groups WHERE name = 'Teilnehmer'"), '1');
  assert.equal(await installation.sql("SELECT g.name FROM installation i JOIN groups g ON g.id = i.admin_group_id"), 'admin');
  assert.equal(await installation.sql('SELECT count(*) FROM groups'), '2');
  assert.equal(await installation.sql('SELECT count(*) FROM group_memberships'), '3');
  // Only the built-in admin joins the admin group; the existing participant does not.
  assert.equal(await installation.sql("SELECT a.nickname FROM group_memberships m JOIN accounts a ON a.id = m.account_id JOIN installation i ON i.admin_group_id = m.group_id"), 'Admin');
  assert.equal(await installation.sql("SELECT count(*) FROM group_memberships m JOIN accounts a ON a.id = m.account_id JOIN installation i ON i.participant_group_id = m.group_id WHERE a.nickname = 'Bestehend'"), '1');
  assert.equal(await installation.sql("SELECT password_hash FROM accounts WHERE nickname = 'Bestehend'"), 'alter-hash');
});

test('Concurrent initialization creates exactly one account and one default group.', async (t) => {
  const installation = isolatedInstallation(t);
  await installation.migrate();
  await Promise.all([
    installation.compose(['run', '--no-deps', '--rm', 'initialize'], { LEETNET_ADMIN_PASSWORD: 'Parallel-A' }),
    installation.compose(['run', '--no-deps', '--rm', 'initialize'], { LEETNET_ADMIN_PASSWORD: 'Parallel-B' }),
  ]);
  assert.equal(await installation.sql('SELECT count(*) FROM group_memberships m JOIN installation i ON i.admin_group_id = m.group_id'), '1');
  assert.equal(await installation.sql("SELECT string_agg(name, ',' ORDER BY name) FROM groups"), 'Admin,Teilnehmer');
  assert.equal(await installation.sql('SELECT count(*) FROM group_memberships'), '2');
  assert.equal(await installation.sql('SELECT count(*) FROM installation'), '1');
  const hash = await installation.sql("SELECT password_hash FROM accounts WHERE nickname = 'Admin'");
  assert.notEqual(await verifyPassword('Parallel-A', hash), await verifyPassword('Parallel-B', hash));
});

test('A missing initial password or a duplicate admin nickname rolls back initialization.', async (t) => {
  const installation = isolatedInstallation(t, { initialPassword: '' });
  await installation.migrate();
  await assert.rejects(installation.compose(['run', '--no-deps', '--rm', 'initialize']), /LEETNET_ADMIN_PASSWORD/);
  assert.equal(await installation.sql('SELECT count(*) FROM accounts'), '0');
  assert.equal(await installation.sql('SELECT count(*) FROM groups'), '0');
  assert.equal(await installation.sql('SELECT count(*) FROM installation'), '0');

  await installation.sql("INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('admin', 'Vorhanden', 'Konto', 'alter-hash')");
  await assert.rejects(installation.compose(['run', '--no-deps', '--rm', 'initialize'], { LEETNET_ADMIN_PASSWORD: 'Startpasswort-123' }), /Nickname "Admin" is already in use/);
  assert.equal(await installation.sql("SELECT password_hash FROM accounts WHERE nickname = 'Admin'"), 'alter-hash');
  assert.equal(await installation.sql('SELECT count(*) FROM groups'), '0');
  assert.equal(await installation.sql('SELECT count(*) FROM group_memberships'), '0');
  assert.equal(await installation.sql('SELECT count(*) FROM installation'), '0');
});

test('The first installation takes over the given LAN name and rejects an invalid one as a whole.', async (t) => {
  const installation = isolatedInstallation(t);
  await installation.migrate();
  await assert.rejects(installation.compose(['run', '--no-deps', '--rm', 'initialize'], { LEETNET_PARTY_NAME: 'x'.repeat(121) }), /LEETNET_PARTY_NAME/);
  assert.equal(await installation.sql('SELECT count(*) FROM accounts'), '0');
  assert.equal(await installation.sql('SELECT count(*) FROM installation'), '0');

  await installation.compose(['run', '--no-deps', '--rm', 'initialize'], { LEETNET_PARTY_NAME: '  ColdOak LAN  ' });
  assert.equal(await installation.sql('SELECT party_name FROM installation'), 'ColdOak LAN');
  await installation.compose(['run', '--no-deps', '--rm', 'initialize'], { LEETNET_PARTY_NAME: 'Anderer Name' });
  assert.equal(await installation.sql('SELECT party_name FROM installation'), 'ColdOak LAN');
});
