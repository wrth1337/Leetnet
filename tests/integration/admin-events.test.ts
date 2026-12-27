import assert from 'node:assert/strict';
import { test } from 'node:test';
import { databaseClient } from '../fixtures/web-app';
import { toLocalInput } from '../../src/domain/schedule';
import type { TournamentData } from '../../src/domain/tournaments';
import { solidPng } from '../fixtures/images';
import { setUpFiles } from '../fixtures/files-app';

type Fields = Record<string, string | Blob>;
const inHours = (hours: number) => toLocalInput(new Date(Date.now() + hours * 3_600_000));

async function setUp(t: Parameters<typeof setUpFiles>[0]) {
  const app = await setUpFiles(t);
  const { sql, request, cookieOf } = app;
  const signIn = async (nickname: string, password?: string) => {
    const Cookie = await cookieOf(nickname, password);
    const send = (method: string, path: string, fields: Fields = {}) => {
      const body = new FormData();
      for (const [name, value] of Object.entries(fields)) body.set(name, value);
      return request(path, { method, headers: { Cookie, Origin: app.origin }, body });
    };
    return {
      post: (path: string, fields?: Fields) => send('POST', path, fields),
      delete: (path: string) => send('DELETE', path),
      get: (path: string) => request(path, { headers: { Cookie } }),
    };
  };
  const admin = await signIn('Admin', 'Admin-Test-123');
  const count = async () => Number(await sql('SELECT count(*) FROM admin_events'));
  // Exactly one new entry, by the given actor, with this action, target and summary.
  const logged = async (work: () => Promise<Response>, action: string, target: string, summary: string, actor = 'Admin') => {
    const before = await count();
    const response = await work();
    assert.ok(response.status < 400, `${action}: ${response.status} ${await response.clone().text()}`);
    assert.equal(await count(), before + 1, action);
    assert.equal(
      await sql(`SELECT e.actor_name, a.nickname, e.action, e.target_kind || ':' || coalesce(e.target_id::text, '-'), e.summary
                 FROM admin_events e JOIN accounts a ON a.id = e.actor_id ORDER BY e.id DESC LIMIT 1`),
      [actor, actor, action, target, summary].join('|'),
    );
    return response;
  };
  const silent = async (work: () => Promise<Response>, status?: number) => {
    const before = await count();
    const response = await work();
    if (status === undefined) assert.ok(response.status < 400, `${response.status} ${await response.clone().text()}`);
    else assert.equal(response.status, status, await response.clone().text());
    assert.equal(await count(), before, 'no entry');
  };
  const idOf = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  return { ...app, admin, signIn, logged, silent, idOf };
}

test('Every action on accounts, groups and settings writes one entry; repeating or refusing it writes none.', async (t) => {
  const { admin, signIn, logged, silent, idOf, sql } = await setUp(t);
  const nora = await idOf('Nora');
  const account = (id: string) => `/admin/api/participants/${id}`;

  const created = await admin.post('/admin/api/participants', { firstName: 'Kim', lastName: 'Kurz' });
  const { nickname } = await created.json() as { nickname: string };
  const kim = await idOf(nickname);
  assert.equal(await sql('SELECT action, target_id, target_name, summary FROM admin_events'),
    `account.created|${kim}|${nickname}|Created account "${nickname}" (#${kim})`);
  await silent(() => admin.post('/admin/api/participants', { firstName: '', lastName: 'Kurz' }), 422);
  await logged(() => admin.post('/admin/api/participants/import', { intent: 'create', csv: 'Vorname;Nachname;Gruppen\nMax;Muster;Admin\nMia;Muster;\n' }),
    'account.imported', 'account:-', 'Imported 2 accounts from a CSV file, 1 of them admins');
  await silent(() => admin.post('/admin/api/participants/import', { intent: 'preview', csv: 'Vorname;Nachname\nMo;Muster\n' }));

  const label = `account "Nora" (#${nora})`;
  await logged(() => admin.post(account(nora), { intent: 'names', firstName: 'Nora', lastName: 'Neu' }),
    'account.name-changed', `account:${nora}`, `Changed the first or last name of ${label}`);
  await silent(() => admin.post(account(nora), { intent: 'names', firstName: 'Nora', lastName: 'Neu' }));
  await logged(() => admin.post(account(nora), { intent: 'seat', seat: 'A1' }), 'account.seat-changed', `account:${nora}`, `Changed the seat of ${label}`);
  const noraClient = await signIn('Nora');
  await silent(() => noraClient.post('/account/seat', { seat: 'A2' }));
  await silent(() => noraClient.post(account(nora), { intent: 'password' }), 403);
  const reset = await logged(() => admin.post(account(nora), { intent: 'password' }),
    'account.password-reset', `account:${nora}`, `Reset the password of ${label}`);
  const { password } = await reset.json() as { password: string };
  assert.equal(await sql(`SELECT count(*) FROM admin_events e WHERE position('${password}' IN e::text) > 0`), '0');
  await logged(() => admin.post(account(nora), { intent: 'disable' }), 'account.disabled', `account:${nora}`, `Disabled ${label}`);
  await silent(() => admin.post(account(nora), { intent: 'disable' }));
  await silent(() => admin.post(account(nora), { intent: 'password' }), 404);
  await logged(() => admin.post(account(nora), { intent: 'enable' }), 'account.enabled', `account:${nora}`, `Enabled ${label}`);
  await silent(() => admin.post(account(nora), { intent: 'enable' }), 404);

  const team = await (await admin.post('/admin/api/groups', { name: 'Team' })).json() as { id: string };
  assert.equal(await sql('SELECT summary FROM admin_events ORDER BY id DESC LIMIT 1'), `Created group "Team" (#${team.id})`);
  await silent(() => admin.post('/admin/api/groups', { name: 'team' }), 409);
  const group = `/admin/api/groups/${team.id}`;
  const target = `group:${team.id}`;
  await logged(() => admin.post(group, { intent: 'rename', name: 'Crew' }), 'group.renamed', target,
    `Renamed group "Crew" (#${team.id}) from "Team" to "Crew"`);
  const crew = `group "Crew" (#${team.id})`;
  await silent(() => admin.post(group, { intent: 'rename', name: 'Crew' }));
  await logged(() => admin.post(group, { intent: 'color', color: 'red' }), 'group.color-changed', target,
    `Changed the color of ${crew} from neutral to red`);
  await silent(() => admin.post(group, { intent: 'color', color: 'red' }));
  await logged(() => admin.post(group, { intent: 'grant', action: 'schedule.manage' }), 'group.right-granted', target, `Granted schedule.manage to ${crew}`);
  await silent(() => admin.post(group, { intent: 'grant', action: 'schedule.manage' }));
  await logged(() => admin.post(group, { intent: 'revoke', action: 'schedule.manage' }), 'group.right-revoked', target, `Revoked schedule.manage from ${crew}`);
  await silent(() => admin.post(group, { intent: 'revoke', action: 'schedule.manage' }));
  await logged(() => admin.post(group, { intent: 'add-member', accountId: nora }), 'group.member-added', target, `Added ${label} to ${crew}`);
  await silent(() => admin.post(group, { intent: 'add-member', accountId: nora }));
  await logged(() => admin.post(group, { intent: 'remove-member', accountId: nora }), 'group.member-removed', target, `Removed ${label} from ${crew}`);
  await silent(() => admin.post(group, { intent: 'remove-member', accountId: nora }));
  await sql(`WITH a AS (INSERT INTO announcements (author_id, title, body) VALUES (${nora}, 'Intern', 'Text') RETURNING id)
    INSERT INTO announcement_audience (announcement_id, group_id) SELECT id, ${team.id} FROM a`);
  await logged(() => admin.post(group, { intent: 'delete' }), 'group.deleted', target,
    `Deleted ${crew} with 0 members, which withdrew 1 announcements`);
  await silent(() => admin.post(group, { intent: 'delete' }), 404);

  const setting = 'setting:-';
  await logged(() => admin.post('/admin/api/features', { feature: 'polls', enabled: 'off' }), 'setting.feature-switched', setting, 'Switched the feature polls off');
  await silent(() => admin.post('/admin/api/features', { feature: 'polls', enabled: 'off' }));
  await logged(() => admin.post('/admin/api/features', { feature: 'polls', enabled: 'on' }), 'setting.feature-switched', setting, 'Switched the feature polls on');
  const partyName = await sql('SELECT party_name FROM installation');
  await logged(() => admin.post('/admin/api/party-name', { partyName: 'ColdOak' }), 'setting.party-name-changed', setting,
    `Changed the party name from "${partyName}" to "ColdOak"`);
  await silent(() => admin.post('/admin/api/party-name', { partyName: 'ColdOak' }));
  await logged(() => admin.post('/admin/api/time-zone', { timeZone: 'Europe/London' }), 'setting.time-zone-changed', setting,
    'Changed the time zone from "Europe/Berlin" to "Europe/London"');
  await silent(() => admin.post('/admin/api/time-zone', { timeZone: 'Europe/London' }));
  await admin.post('/admin/api/time-zone', { timeZone: 'Europe/Berlin' });
  await logged(() => admin.post('/admin/api/party-logo', { logo: new Blob([new Uint8Array(solidPng(1, 2, 3))]) }), 'setting.logo-changed', setting, 'Uploaded a party logo');
  await logged(() => admin.post('/admin/api/party-logo/remove'), 'setting.logo-removed', setting, 'Removed the party logo');
  await silent(() => admin.post('/admin/api/party-logo/remove'));
  await logged(() => admin.post('/admin/api/screen-settings', { version: '1', seconds: '20' }), 'setting.screen-changed', setting,
    'Set the projector view to 20 s per slide, 0 pages, hidden: programme, announcements, polls, tournaments, results, figures, bar');
  await silent(() => admin.post('/admin/api/screen-settings', { version: '2', seconds: '20' }));
  const limits = { bandwidthMb: '70', maxPerAccount: '3', freeBelowMb: '40' };
  await logged(() => admin.post('/admin/api/download-settings', limits), 'setting.download-limits-changed', setting,
    'Set the download limits to 70 MB/s, 3 per account, free below 40 MB');
  await silent(() => admin.post('/admin/api/download-settings', limits));
  await logged(() => admin.post('/admin/api/upload-settings', { maxFileMb: '500' }), 'setting.upload-limit-changed', setting,
    'Limited uploads to 500 MB per file');
  await silent(() => admin.post('/admin/api/upload-settings', { maxFileMb: '500' }));
  await logged(() => admin.post('/admin/api/upload-settings', { maxFileMb: '0' }), 'setting.upload-limit-changed', setting,
    'Removed the size limit of uploads');
});

test('Moderating chat, files and content writes one entry each, without any text of the message.', async (t) => {
  const { admin, signIn, logged, silent, idOf, sql, categoryId, storeFile } = await setUp(t);
  const [olga, tina] = [await idOf('Olga'), await idOf('Tina')];
  const orga = await sql(`SELECT id FROM groups WHERE name = 'Orga'`);
  await sql(`INSERT INTO group_grants (group_id, action_key) VALUES (${orga}, 'tournaments.manage')`);

  const { id: roomId } = await (await admin.post('/admin/api/rooms', { name: 'Taktik' })).json() as { id: string };
  assert.equal(await sql('SELECT summary FROM admin_events'), `Created room "Taktik" (#${roomId})`);
  const room = `/admin/api/rooms/${roomId}`;
  await logged(() => admin.post(room, { intent: 'rename', name: 'Plan' }), 'room.renamed', `room:${roomId}`, `Renamed room "Plan" (#${roomId}) from "Taktik" to "Plan"`);
  await silent(() => admin.post(room, { intent: 'rename', name: 'Plan' }));
  const grant = { intent: 'grant', groupId: orga, access: 'write' };
  const access = (kind: string, name: string, id: string, level: string) => `Set the access of group "Orga" (#${orga}) to ${kind} "${name}" (#${id}) to "${level}"`;
  await logged(() => admin.post(room, grant), 'room.access-changed', `room:${roomId}`, access('room', 'Plan', roomId, 'write'));
  await silent(() => admin.post(room, grant));
  await logged(() => admin.post(room, { ...grant, access: 'none' }), 'room.access-changed', `room:${roomId}`, access('room', 'Plan', roomId, 'none'));
  await silent(() => admin.post(room, { ...grant, access: 'none' }));
  const messageId = await sql(`INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
    VALUES (${tina}, ${roomId}, gen_random_uuid(), 'Geheimtext') RETURNING id`);
  const message = `/chat/rooms/${roomId}/messages/${messageId}`;
  await logged(() => admin.delete(message), 'message.removed', `message:${messageId}`,
    `Removed message #${messageId} by account "Tina" (#${tina}) from room "Plan" (#${roomId})`);
  await silent(() => admin.delete(message));
  assert.equal(await sql(`SELECT count(*) FROM admin_events e WHERE e::text LIKE '%Geheimtext%'`), '0');
  await logged(() => admin.post(room, { intent: 'delete' }), 'room.deleted', `room:${roomId}`, `Deleted room "Plan" (#${roomId}) with 1 messages`);

  const { id: driversId } = await (await admin.post('/admin/api/file-categories', { name: 'Treiber' })).json() as { id: string };
  const category = `/admin/api/file-categories/${driversId}`;
  await logged(() => admin.post(category, { intent: 'rename', name: 'Tools' }), 'category.renamed', `category:${driversId}`,
    `Renamed category "Tools" (#${driversId}) from "Treiber" to "Tools"`);
  await silent(() => admin.post(category, { intent: 'rename', name: 'Tools' }));
  await silent(() => admin.post(category, { intent: 'rename', name: 'patches' }), 409);
  await logged(() => admin.post(category, { ...grant, access: 'upload' }), 'category.access-changed', `category:${driversId}`, access('category', 'Tools', driversId, 'upload'));
  await silent(() => admin.post(category, { ...grant, access: 'upload' }));
  const file = await storeFile('patch.zip', 10);
  const own = await storeFile('eigene.zip', 10);
  await logged(() => admin.post(`/files/${file}/manage`, { intent: 'move', categoryId: driversId }), 'file.moved', `file:${file}`,
    `Moved file "patch.zip" (#${file}) from category "Patches" (#${categoryId}) to "Tools" (#${driversId})`);
  await silent(() => admin.post(`/files/${file}/manage`, { intent: 'move', categoryId: driversId }));
  await silent(() => admin.post(category, { intent: 'delete' }), 409);
  await logged(() => admin.post(`/files/${file}/manage`, { intent: 'delete' }), 'file.deleted', `file:${file}`,
    `Deleted file "patch.zip" (#${file}) from category "Tools" (#${driversId})`);
  const olgaClient = await signIn('Olga');
  await silent(() => olgaClient.post(`/files/${own}/manage`, { intent: 'delete' }));
  await logged(() => admin.post(category, { intent: 'delete' }), 'category.deleted', `category:${driversId}`, `Deleted category "Tools" (#${driversId})`);

  const page = await sql(`INSERT INTO pages (author_id, title, body) VALUES (${olga}, 'Regeln', 'Text') RETURNING id`);
  await silent(() => olgaClient.post(`/admin/api/pages/${page}`, { intent: 'delete' }), 403);
  await logged(() => admin.post(`/admin/api/pages/${page}`, { intent: 'delete' }), 'page.deleted', `page:${page}`, `Deleted page "Regeln" (#${page})`);
  await silent(() => admin.post(`/admin/api/pages/${page}`, { intent: 'delete' }), 404);
  const news = await sql(`INSERT INTO announcements (author_id, title, body) VALUES (${olga}, 'Pizza', 'Text') RETURNING id`);
  const [foreign, mine] = (await sql(`INSERT INTO announcement_comments (announcement_id, author_id, body)
    SELECT ${news}, a.id, 'Kommentar' FROM accounts a WHERE a.nickname IN ('Tina', 'Admin') ORDER BY a.nickname DESC RETURNING id`)).split('\n');
  await logged(() => admin.post(`/announcements/${news}/comments/${foreign}/delete`), 'comment.deleted', `comment:${foreign}`,
    `Deleted comment #${foreign} by account "Tina" (#${tina}) on announcement "Pizza" (#${news})`);
  await silent(() => admin.post(`/announcements/${news}/comments/${mine}/delete`));
  const announcement = `/admin/api/announcements/${news}`;
  for (const [intent, action, verb] of [['withdraw', 'withdrawn', 'Withdrew'], ['restore', 'restored', 'Restored'], ['delete', 'deleted', 'Deleted']] as const) {
    await logged(() => admin.post(announcement, { intent }), `announcement.${action}`, `announcement:${news}`, `${verb} announcement "Pizza" (#${news})`);
    if (intent !== 'delete') await silent(() => admin.post(announcement, { intent }));
  }
  const item = await sql(`INSERT INTO schedule_items (title, starts_at, description, author_id)
    VALUES ('Siegerehrung', now(), '', ${olga}) RETURNING id`);
  await logged(() => admin.post(`/schedule/items/${item}`, { intent: 'delete' }), 'schedule-item.deleted', `schedule-item:${item}`,
    `Deleted schedule item "Siegerehrung" (#${item})`);

  // A leader without admin rights shows as the actor.
  const fields = {
    title: 'Cup', format: 'knockout', maxParticipants: '4', startsAt: inHours(48), registrationClosesAt: inHours(24),
    location: '', gameMode: '', rules: '',
  };
  const newTournament = async () => (await (await olgaClient.post('/tournaments/items', fields)).json() as { id: string }).id;
  const cup = await newTournament();
  const act = (intent: string, more: Fields = {}) => olgaClient.post(`/tournaments/${cup}/actions`, { intent, ...more });
  const read = async () => (await (await olgaClient.get(`/tournaments/${cup}/data`)).json() as TournamentData).tournament;
  for (const nickname of ['Admin', 'Olga', 'Tina', 'Nora']) {
    const accountId = await idOf(nickname);
    await silent(() => act('admit', { accountId }));
  }
  await silent(() => act('close'));
  await silent(() => act('draw'));
  const seeding = (await read()).seeding!.join(',');
  await silent(() => act('start', { seeding }));
  const semi = (await read()).matches.find((match) => match.round === 1)!;
  const score = { matchId: semi.id, homeScore: '2', awayScore: '0' };
  await silent(() => act('result', score));
  await silent(() => act('correct', { ...score, dependents: '' }));
  const label = `tournament "Cup" (#${cup})`;
  await logged(() => act('correct', { ...score, homeScore: '3', dependents: '' }), 'tournament.result-corrected', `tournament:${cup}`,
    `Corrected match #${semi.id} of ${label} from 2:0 to 3:0`, 'Olga');
  await silent(() => act('correct', { ...score, homeScore: '1', awayScore: '1', dependents: '' }), 422);
  const open = (await read()).matches.find((match) => match.round === 1 && match.id !== semi.id)!;
  const entryId = open.homeEntryId!;
  const entrant = await sql(`SELECT a.nickname FROM tournament_entries e JOIN accounts a ON a.id = e.account_id WHERE e.id = ${entryId}`);
  await logged(() => act('drop-out', { entryId }), 'tournament.entry-dropped-out', `tournament:${cup}`,
    `Let entry "${entrant}" (#${entryId}) drop out of ${label}`, 'Olga');
  const dependents = [open, ...(await read()).matches.filter((match) => match.round === 2)].map(({ id }) => id).join(',');
  await logged(() => act('reinstate', { entryId, dependents }),
    'tournament.entry-reinstated', `tournament:${cup}`, `Took entry "${entrant}" (#${entryId}) back into ${label}`, 'Olga');
  await logged(() => act('cancel'), 'tournament.cancelled', `tournament:${cup}`, `Cancelled ${label}`, 'Olga');
  await silent(() => act('cancel'), 409);
  const second = await newTournament();
  await logged(() => olgaClient.post(`/tournaments/${second}/actions`, { intent: 'delete' }), 'tournament.deleted', `tournament:${second}`,
    `Deleted tournament "Cup" (#${second})`, 'Olga');

  // Only taking back a valid attempt corrects a leaderboard.
  const { id: board } = await (await olgaClient.post('/tournaments/items', {
    ...fields, title: 'Jenga', format: 'leaderboard', scoring: 'points', attemptLimit: '', maxParticipants: '',
  })).json() as { id: string };
  const actOnBoard = (intent: string, more: Fields = {}) => olgaClient.post(`/tournaments/${board}/actions`, { intent, ...more });
  await silent(() => actOnBoard('admit', { accountId: tina }));
  await sql(`UPDATE tournaments SET starts_at = now() - interval '1 hour', registration_closes_at = now() - interval '1 hour' WHERE id = ${board}`);
  const player = await sql(`SELECT id FROM tournament_entries WHERE tournament_id = ${board}`);
  await silent(() => actOnBoard('enter-attempt', { entryId: player, value: '10' }));
  const attemptId = await sql('SELECT id FROM tournament_attempts');
  await logged(() => actOnBoard('reject-attempt', { attemptId }), 'tournament.attempt-rejected', `tournament:${board}`,
    `Rejected the valid attempt #${attemptId} of entry "Tina" (#${player}) in tournament "Jenga" (#${board})`, 'Olga');
  await silent(() => actOnBoard('reject-attempt', { attemptId }), 409);
});

test('An action and its entry are stored together or not at all.', async (t) => {
  const { admin, silent, idOf, sql } = await setUp(t);
  const nora = await idOf('Nora');
  await sql(`CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'refused by the test'; END $$`);

  // Fails at the commit, after both were written.
  await sql(`CREATE CONSTRAINT TRIGGER refuse_group AFTER INSERT ON groups DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION refuse()`);
  await silent(() => admin.post('/admin/api/groups', { name: 'Team' }), 500);
  await sql('DROP TRIGGER refuse_group ON groups');

  await sql('CREATE TRIGGER refuse_entry BEFORE INSERT ON admin_events FOR EACH ROW EXECUTE FUNCTION refuse()');
  const hash = await sql(`SELECT password_hash FROM accounts WHERE id = ${nora}`);
  await silent(() => admin.post('/admin/api/groups', { name: 'Team' }), 500);
  await silent(() => admin.post(`/admin/api/participants/${nora}`, { intent: 'password' }), 500);
  await silent(() => admin.post('/admin/api/features', { feature: 'chat', enabled: 'off' }), 500);
  assert.equal(await sql(`SELECT count(*) FROM groups WHERE name = 'Team'`), '0');
  assert.equal(await sql(`SELECT password_hash FROM accounts WHERE id = ${nora}`), hash);
  assert.equal(await sql('SELECT disabled_features FROM installation'), '{}');
});

test('A deleted account stays in the log under its last nickname.', async (t) => {
  const { admin, signIn, logged, silent, idOf, sql } = await setUp(t);
  const nora = await idOf('Nora');
  await sql(`INSERT INTO group_memberships (account_id, group_id) SELECT ${nora}, admin_group_id FROM installation`);
  const group = await (await (await signIn('Nora')).post('/admin/api/groups', { name: 'Team' })).json() as { id: string };
  await admin.post(`/admin/api/participants/${nora}`, { intent: 'names', firstName: 'Nora', lastName: 'Neu' });
  assert.equal((await (await signIn('Nora')).post('/account/nickname', { nickname: 'Nordlicht' })).status < 400, true);

  // An account with content stays, and so do its entries.
  await sql(`INSERT INTO pages (author_id, title, body) VALUES (${nora}, 'Seite', 'Text')`);
  await silent(() => admin.post(`/admin/api/participants/${nora}`, { intent: 'delete' }), 409);
  assert.equal(await sql(`SELECT actor_name FROM admin_events WHERE actor_id = ${nora}`), 'Nora');
  await sql(`DELETE FROM pages`);

  await logged(() => admin.post(`/admin/api/participants/${nora}`, { intent: 'delete' }), 'account.deleted', `account:${nora}`,
    `Deleted account "Nordlicht" (#${nora})`);
  assert.equal(await sql(`SELECT actor_id IS NULL, actor_name, summary FROM admin_events WHERE action = 'group.created'`),
    `t|Nordlicht|Created group "Team" (#${group.id})`);
  assert.equal(await sql(`SELECT target_name, summary FROM admin_events WHERE action = 'account.name-changed'`),
    `Nordlicht|Changed the first or last name of account "Nora" (#${nora})`);
});

test('Two admins changing each other at the same moment do not deadlock.', async (t) => {
  const { admin, signIn, idOf, sql, database } = await setUp(t);
  const [first, nora] = [await idOf('Admin'), await idOf('Nora')];
  await sql(`INSERT INTO group_memberships (account_id, group_id) SELECT ${nora}, admin_group_id FROM installation`);
  const noraClient = await signIn('Nora');

  // Both changes lock their target and then stop at the log, until the table is released.
  const blocker = await databaseClient(t, database);
  await blocker.query('BEGIN');
  await blocker.query('LOCK TABLE admin_events IN SHARE MODE');
  const both = [
    admin.post(`/admin/api/participants/${nora}`, { intent: 'seat', seat: 'A1' }),
    noraClient.post(`/admin/api/participants/${first}`, { intent: 'names', firstName: 'Ada', lastName: 'Admin' }),
  ];
  const waiting = `SELECT count(*) FROM pg_locks WHERE relation = 'admin_events'::regclass AND NOT granted`;
  for (let attempt = 0; await sql(waiting) !== '2'; attempt += 1) {
    assert.ok(attempt < 100, 'both changes reach the log');
    await new Promise((resolve) => { setTimeout(resolve, 50); });
  }
  await blocker.query('COMMIT');
  assert.deepEqual((await Promise.all(both)).map(({ status }) => status), [200, 200]);
  assert.equal(await sql('SELECT count(*) FROM admin_events'), '2');
});
