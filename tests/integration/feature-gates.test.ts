import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { setUpFiles } from '../fixtures/files-app';

const offTitle = 'Diese Funktion ist ausgeschaltet';

test('A switched-off area refuses its entries and leaves no trace; switched on again, all is as before.', async (t) => {
  const { sql, cookieOf, request, as, storeFile, upload, app } = await setUpFiles(t);
  const origin = app.origin;
  await sql(`
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE g.name = 'Teilnehmer' AND a.nickname <> 'Admin';
    INSERT INTO pages (title, body, author_id, navigation_added_at)
      SELECT 'Hausregeln', 'Leise sein.', id, now() FROM accounts WHERE nickname = 'Olga';
    INSERT INTO announcements (title, body, author_id)
      SELECT 'Pizzabestellung', 'Bis acht.', id FROM accounts WHERE nickname = 'Olga';
    INSERT INTO schedule_items (title, starts_at, author_id)
      SELECT 'Grillabend', now() - interval '10 minutes', id FROM accounts WHERE nickname = 'Olga';
    INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, created_by)
      SELECT 'Kickercup', 'knockout', 8, now() + interval '1 hour', now() + interval '30 minutes', id
      FROM accounts WHERE nickname = 'Olga';
  `);
  const pageId = await sql('SELECT id FROM pages');
  const announcementId = await sql('SELECT id FROM announcements');
  const tournamentId = await sql('SELECT id FROM tournaments');
  const roomId = await sql('SELECT id FROM chat_rooms WHERE is_system');
  const olgaId = await sql("SELECT id FROM accounts WHERE nickname = 'Olga'");
  const fileId = await storeFile('patch.zip', 3);

  const admin = await cookieOf('Admin', 'Admin-Test-123');
  const tina = await cookieOf('Tina');
  const get = (path: string, cookie = tina) => request(path, { headers: { Cookie: cookie }, redirect: 'manual' });
  const html = async (path: string, cookie = tina) => (await get(path, cookie)).text();
  // The visible page without the data React sends along for hydration.
  const view = async (path: string, cookie = tina) => (await html(path, cookie)).replace(/<script\b[\s\S]*?<\/script>/g, '');
  const post = (path: string, fields: Record<string, string>, cookie = admin) => request(path, {
    method: 'POST', headers: { Cookie: cookie, Origin: origin }, body: new URLSearchParams(fields),
  });
  const switchTo = async (feature: string, enabled: 'on' | 'off') =>
    assert.equal((await post('/admin/api/features', { feature, enabled })).status, 200);
  const refused = async (response: Response, what: string) => {
    assert.equal(response.status, 403, what);
    assert.equal((await response.json() as { reason?: string }).reason, 'feature-off', what);
  };

  const socket = await new Promise<Socket>((resolve, reject) => {
    const connection = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: tina, Origin: origin }, reconnection: false });
    t.after(() => connection.disconnect());
    connection.once('connect', () => resolve(connection));
    connection.once('connect_error', reject);
  });
  const sendToRoom = () => socket.timeout(5_000).emitWithAck('chat:send',
    { chat: { kind: 'room', id: roomId }, clientMessageId: randomUUID(), body: 'Hallo' }) as Promise<{ ok: boolean; error?: string }>;

  type Case = {
    feature: string;
    // Pages that show the status page instead.
    pages: string[];
    // Reading entries as Tina, writing entries as the admin.
    reads: string[];
    writes: [string, Record<string, string>][];
    // The sidebar link and the text on the home page that go away.
    link?: string;
    home: string;
    // The admin view that stays, with a hint.
    adminView?: string;
  };
  const cases: Case[] = [
    {
      feature: 'chat', pages: ['/chat', `/chat/rooms/${roomId}`, `/chat/direct/${olgaId}`],
      reads: ['/chat/list', '/chat/unread', '/chat/people?q=Ol', `/chat/rooms/${roomId}/messages`, `/chat/direct/${olgaId}/messages`],
      writes: [['/admin/api/rooms', { name: 'Neu' }]], link: 'href="/chat"', home: 'id="home-chats"', adminView: '/admin/chat-rooms',
    },
    {
      feature: 'files', pages: ['/files', `/files/${fileId}`], reads: [`/files/${fileId}/download-slot`],
      writes: [['/admin/api/file-categories', { name: 'Neu' }], ['/admin/api/download-settings', {}]],
      link: 'href="/files"', home: 'href="/files"', adminView: '/admin/files',
    },
    {
      feature: 'announcements', pages: ['/announcements', `/announcements/${announcementId}`, '/announcements/new', '/announcements/withdrawn'],
      reads: ['/announcements/list'],
      writes: [['/announcements/create', { title: 'A', body: 'B' }], [`/announcements/${announcementId}/comments`, { body: 'Ja' }],
        [`/admin/api/announcements/${announcementId}`, { intent: 'delete' }]],
      link: 'href="/announcements"', home: 'Pizzabestellung', adminView: '/admin/announcements',
    },
    {
      feature: 'schedule', pages: ['/schedule'], reads: ['/schedule/list'],
      writes: [['/schedule/items', { title: 'Neu' }]], link: 'href="/schedule"', home: 'Grillabend',
    },
    {
      feature: 'tournaments', pages: ['/tournaments', `/tournaments/${tournamentId}`, '/tournaments/new'],
      reads: ['/tournaments/list', `/tournaments/${tournamentId}/data`],
      writes: [['/tournaments/items', { title: 'Neu' }], [`/tournaments/${tournamentId}/actions`, { action: 'register' }]],
      link: 'href="/tournaments"', home: 'Kickercup',
    },
    {
      feature: 'pages', pages: [`/pages/${pageId}`, '/pages/all', '/pages/new'], reads: ['/pages/images/1'],
      writes: [['/pages', { title: 'A', body: 'B' }], ['/pages/images', {}], [`/admin/api/pages/${pageId}`, { intent: 'delete' }]],
      link: `href="/pages/${pageId}"`, home: 'Hausregeln', adminView: '/admin/pages',
    },
  ];
  const counts = () => sql(`SELECT (SELECT count(*) FROM chat_rooms), (SELECT count(*) FROM file_categories),
    (SELECT count(*) FROM files), (SELECT count(*) FROM announcements), (SELECT count(*) FROM announcement_comments),
    (SELECT count(*) FROM schedule_items), (SELECT count(*) FROM tournaments), (SELECT count(*) FROM pages)`);
  const before = await counts();

  for (const { feature, pages, reads, writes, link, home, adminView } of cases) {
    await t.test(feature, async () => {
      assert.ok((await view('/')).includes(home), `home shows ${home}`);
      await switchTo(feature, 'off');
      for (const path of pages) {
        const page = await view(path);
        assert.ok(page.includes(offTitle), `${path} shows the status page`);
        assert.ok(page.includes('Zur Startseite'), `${path} offers the way back`);
        // Signed out, the address still asks to sign in.
        assert.notEqual((await get(path, '')).status, 200, path);
      }
      for (const path of reads) await refused(await get(path), path);
      for (const [path, fields] of writes) await refused(await post(path, fields), path);
      const start = await view('/');
      assert.ok(!start.includes(home), `home hides ${home}`);
      if (link) assert.ok(!start.includes(link), `sidebar hides ${link}`);
      if (adminView) assert.match(await view(adminView, admin), new RegExp(offTitle));
      await switchTo(feature, 'on');
      assert.ok((await view('/')).includes(home), `home shows ${home} again`);
      assert.ok(!(await view(pages[0]!)).includes(offTitle));
    });
  }
  // Nothing was written or deleted meanwhile.
  assert.equal(await counts(), before);

  await t.test('chat connections stay open and are refused', async () => {
    await switchTo('chat', 'off');
    assert.deepEqual(await sendToRoom(), { ok: false, error: 'feature-off' });
    assert.deepEqual(await socket.timeout(5_000).emitWithAck('chat:join', { kind: 'room', id: roomId }), { ok: false, error: 'feature-off' });
    assert.equal(await sql('SELECT count(*) FROM chat_messages'), '0');
    await switchTo('chat', 'on');
    assert.equal((await sendToRoom()).ok, true);
  });

  await t.test('switching the files off discards started uploads and keeps stored files', async () => {
    const olga = await as('Olga');
    const stored = await upload(olga, 'fertig.zip', Buffer.from('abc'));
    const started = await olga.create('halb.zip', 10);
    assert.equal(started.status, 201);
    const { id } = await started.json() as { id: string };
    await switchTo('files', 'off');
    assert.equal(await sql('SELECT count(*) FROM upload_sessions'), '0');
    await refused(await olga.create('neu.zip', 3), 'new upload');
    await refused(await olga.chunk(id, 0, Buffer.from('abc')), 'chunk');
    const download = await get(stored.url);
    assert.ok(!download.headers.get('content-disposition'));
    await switchTo('files', 'on');
    assert.equal(await (await get(stored.url)).text(), 'abc');
  });

  await t.test('notifications come only from areas that are on; without any there is no bell', async () => {
    const kinds = async () => ((await (await get('/notifications')).json()) as { fresh: { kind: string }[] }).fresh.map((entry) => entry.kind);
    assert.ok((await kinds()).includes('announcement'));
    await switchTo('announcements', 'off');
    assert.ok(!(await kinds()).includes('announcement'));
    await switchTo('chat', 'off');
    await switchTo('tournaments', 'off');
    await refused(await get('/notifications'), 'notifications');
    assert.ok(!(await view('/account')).includes('id="notifications-title"'), 'no notification settings');
    assert.ok(!(await view(`/people/${olgaId}`)).includes('Nachricht senden'));
    for (const feature of ['announcements', 'chat', 'tournaments']) await switchTo(feature, 'on');
    assert.ok((await kinds()).includes('announcement'));
    assert.ok((await view(`/people/${olgaId}`)).includes('Nachricht senden'));
  });

  await t.test('tournament times leave the programme, and rights of a switched-off area cannot be changed', async () => {
    const programme = async () => ((await (await get('/schedule/list')).json()) as { items: { title: string }[] }).items.map((item) => item.title);
    assert.ok((await programme()).includes('Kickercup'));
    await switchTo('tournaments', 'off');
    assert.deepEqual(await programme(), ['Grillabend']);
    const orga = await sql("SELECT id FROM groups WHERE name = 'Orga'");
    await refused(await post(`/admin/api/groups/${orga}`, { intent: 'grant', action: 'tournaments.manage' }), 'grant');
    assert.equal((await post(`/admin/api/groups/${orga}`, { intent: 'grant', action: 'schedule.manage' })).status, 200);
    assert.match(await view('/admin/permissions', admin), /Funktion ausgeschaltet/);
    await switchTo('tournaments', 'on');
    assert.equal((await post(`/admin/api/groups/${orga}`, { intent: 'grant', action: 'tournaments.manage' })).status, 200);
  });
});
