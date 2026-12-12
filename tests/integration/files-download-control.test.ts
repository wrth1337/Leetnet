// Limits for large downloads over the real entry: shared bandwidth, places per account, ending them.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { test, type TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { peakMemory, setUpFiles } from '../fixtures/files-app';

const megabyte = 1_000_000;

type Limits = { bandwidthMb: number; maxPerAccount: number; freeBelowMb: number };
type Running = { id: string; fileName: string; nickname: string; sentBytes: number; totalBytes: number };

// Everything a download needs: small limits, an admin who sees the list and a second account that may download.
async function setUp(t: TestContext, limits: Partial<Limits> = {}, env: Record<string, string> = {}) {
  const files = await setUpFiles(t, env);
  const admin = await files.as('Admin', 'Admin-Test-123');
  const post = (client: typeof admin, path: string, fields: Record<string, string>) =>
    client.send(path, { method: 'POST', body: new URLSearchParams(fields) });
  const setLimits = async (values: Partial<Limits>) => {
    const all = { bandwidthMb: 1, maxPerAccount: 2, freeBelowMb: 1, ...limits, ...values };
    const response = await post(admin, '/admin/api/download-settings',
      Object.fromEntries(Object.entries(all).map(([key, value]) => [key, String(value)])));
    assert.equal(response.headers.get('location'), '/admin/files/downloads?limits=saved#download-limits');
  };
  await setLimits({});
  const running = async () => (await (await admin.send('/admin/api/downloads')).json() as { downloads: Running[] }).downloads;
  const nicknames = async () => (await running()).map((download) => download.nickname).sort();

  const open: Response[] = [];
  t.after(() => Promise.all(open.map((response) => response.body?.cancel().catch(() => undefined))));
  const download = async (client: typeof admin, id: string, headers: Record<string, string> = {}) => {
    const response = await client.send(`/files/${id}`, { headers });
    open.push(response);
    return response;
  };
  const accountId = (nickname: string) => files.sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const groupId = (name: string) => files.sql(`SELECT id FROM groups WHERE name = '${name}'`);
  return { ...files, admin, post, setLimits, running, nicknames, download, accountId, groupId };
}

// Node's streams can be iterated; the DOM types do not say so.
const chunks = (response: Response) => response.body as unknown as AsyncIterable<Uint8Array>;

// Reads to the end. `broken`: the connection closed before the announced length.
async function drain(response: Response) {
  let bytes = 0;
  try {
    for await (const chunk of chunks(response)) bytes += chunk.length;
  } catch {
    return { bytes, broken: true };
  }
  return { bytes, broken: bytes !== Number(response.headers.get('content-length')) };
}

async function until(condition: () => Promise<boolean>, message: string) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await condition()) return;
    await sleep(100);
  }
  assert.fail(message);
}

test('Zwei große Downloads teilen sich die Bandbreite, und eine neue Grenze wirkt sofort.', async (t) => {
  const { as, storeFile, setLimits, download } = await setUp(t, { bandwidthMb: 4 });
  const id = await storeFile('Spiel.zip', 40 * megabyte);
  const responses = [await download(await as('Tina'), id), await download(await as('Olga'), id)];
  assert.deepEqual(responses.map((response) => response.status), [200, 200]);

  const received = [0, 0];
  const reading = responses.map(async (response, index) => {
    for await (const chunk of chunks(response)) received[index]! += chunk.length;
  });
  await sleep(1000);
  const before = [...received];
  await sleep(3000);
  const [first, second] = received.map((bytes, index) => bytes - before[index]!) as [number, number];
  const together = first + second;
  assert.ok(together > 8 * megabyte && together < 16 * megabyte, `${together} bytes in 3 s at 4 MB/s`);
  assert.ok(Math.abs(first - second) < together * 0.15, `Shares: ${first} and ${second}`);

  // At the old limit the rest would take another twelve seconds.
  await setLimits({ bandwidthMb: 100 });
  const raised = Date.now();
  await Promise.all(reading);
  assert.ok(Date.now() - raised < 5000, `The rest took ${Date.now() - raised} ms`);
  assert.deepEqual(received, [40 * megabyte, 40 * megabyte]);
});

test('Ein Konto bekommt höchstens zwei große Downloads, kleine Dateien laufen trotzdem.', async (t) => {
  const { as, storeFile, download, nicknames } = await setUp(t);
  const big = await storeFile('Spiel.zip', 30 * megabyte);
  const small = await storeFile('Patch.zip', megabyte - 1);
  const tina = await as('Tina');
  const slot = async (id: string) => (await tina.send(`/files/${id}/download-slot`)).json();

  assert.deepEqual(await slot(big), { ready: true });
  assert.equal((await download(tina, big)).status, 200);
  // A part requested by a download manager takes a place like a whole file.
  assert.equal((await download(tina, big, { Range: 'bytes=1000000-20000000' })).status, 206);

  const third = await download(tina, big);
  assert.equal(third.status, 429);
  assert.ok(Number(third.headers.get('retry-after')) > 0);
  assert.equal(await third.text(), 'Du hast bereits 2 Downloads laufen. Warte, bis einer fertig ist.');
  assert.deepEqual(await slot(big), { ready: false, maxPerAccount: 2 });
  assert.deepEqual(await slot(small), { ready: true });

  const patch = await download(tina, small);
  assert.deepEqual(await drain(patch), { bytes: megabyte - 1, broken: false });
  assert.equal((await tina.send(`/files/${big}`, { method: 'HEAD' })).status, 200);
  assert.equal((await download(await as('Olga'), big)).status, 200);
  assert.deepEqual(await nicknames(), ['Olga', 'Tina', 'Tina']);
});

test('Ein Admin bricht einen Download ab; Teilnehmer sehen weder Liste noch Einstellungen.', async (t) => {
  const { as, admin, post, storeFile, download, running, sql } = await setUp(t, { maxPerAccount: 1 });
  const id = await storeFile('Spiel.zip', 30 * megabyte);
  const tina = await as('Tina');
  const response = await download(tina, id);
  const [entry] = await running();
  assert.deepEqual(
    { fileName: entry!.fileName, nickname: entry!.nickname, totalBytes: entry!.totalBytes },
    { fileName: 'Spiel.zip', nickname: 'Tina', totalBytes: 30 * megabyte },
  );

  assert.equal((await tina.send('/admin/api/downloads')).status, 403);
  assert.equal((await post(tina, `/admin/api/downloads/${entry!.id}`, { intent: 'cancel' })).status, 403);
  assert.equal((await post(tina, '/admin/api/download-settings',
    { bandwidthMb: '500', maxPerAccount: '9', freeBelowMb: '0' })).status, 403);
  assert.doesNotMatch(await (await tina.send('/admin/files/downloads')).text(), /Laufende Downloads/);
  assert.equal(await sql('SELECT download_bandwidth_mb FROM installation'), '1');
  const invalid = await post(admin, '/admin/api/download-settings', { bandwidthMb: '0', maxPerAccount: '1', freeBelowMb: '1' });
  assert.equal(invalid.headers.get('location'), '/admin/files/downloads?limits=invalid#download-limits');

  assert.equal((await post(admin, `/admin/api/downloads/${entry!.id}`, { intent: 'cancel' })).status, 200);
  assert.deepEqual(await running(), []);
  assert.equal((await drain(response)).broken, true);
  assert.equal((await post(admin, `/admin/api/downloads/${entry!.id}`, { intent: 'cancel' })).status, 404);
  assert.equal((await download(tina, id)).status, 200);
});

test('Abmelden, Passwortwechsel, Passwortreset, Deaktivieren und Löschen beenden die Downloads.', async (t) => {
  const { as, admin, post, storeFile, download, running, nicknames, accountId } = await setUp(t, { maxPerAccount: 5 });
  const id = await storeFile('Spiel.zip', 30 * megabyte);
  const olga = await download(await as('Olga'), id);

  // Signing out ends only what was started with that session.
  const laptop = await as('Tina');
  const phone = await as('Tina');
  const onLaptop = await download(laptop, id);
  const onPhone = await download(phone, id);
  assert.equal((await laptop.send('/logout', { method: 'POST' })).status, 303);
  assert.equal((await drain(onLaptop)).broken, true);
  assert.deepEqual(await nicknames(), ['Olga', 'Tina']);

  // The own password change ends the other sessions.
  const other = await as('Tina');
  const changed = await post(other, '/account/password', { currentPassword: 'Passwort-Dateien-1', newPassword: 'Passwort-Neu-2' });
  assert.equal(changed.status, 200, await changed.clone().text());
  assert.equal((await drain(onPhone)).broken, true);
  assert.deepEqual(await nicknames(), ['Olga']);

  const tina = await accountId('Tina');
  const act = async (intent: string) => {
    const response = await post(admin, `/admin/api/participants/${tina}`, { intent });
    assert.equal(response.status, 200, await response.clone().text());
    return response.json() as Promise<{ password?: string }>;
  };
  let secret = 'Passwort-Neu-2';
  for (const intent of ['password', 'disable', 'delete']) {
    const response = await download(await as('Tina', secret), id);
    assert.equal(response.status, 200);
    const { password } = await act(intent);
    secret = password ?? secret;
    assert.equal((await drain(response)).broken, true, intent);
    assert.deepEqual(await nicknames(), ['Olga'], intent);
    if (intent === 'disable') await act('enable');
  }
  assert.equal((await running())[0]!.nickname, 'Olga');
  await olga.body!.cancel();
});

test('Entzogenes Recht und Verschieben beenden nur die nicht mehr erlaubten Downloads.', async (t) => {
  const { as, admin, post, sql, categoryId, storeFile, download, nicknames, accountId, groupId } = await setUp(t);
  const id = await storeFile('Spiel.zip', 30 * megabyte);
  await sql("INSERT INTO file_categories (name) VALUES ('Intern')");
  const internal = await sql("SELECT id FROM file_categories WHERE name = 'Intern'");
  await sql(`INSERT INTO file_category_grants (category_id, group_id, access)
    SELECT ${internal}, id, 'upload' FROM groups WHERE name = 'Orga'`);
  const tina = await as('Tina');
  const olga = await as('Olga');
  const spectators = await groupId('Zuschauer');
  const both = async () => {
    const responses = [await download(tina, id), await download(olga, id)] as const;
    assert.deepEqual(responses.map((response) => response.status), [200, 200]);
    return responses;
  };
  const onlyTinaEnds = async ([mine, theirs]: Awaited<ReturnType<typeof both>>, message: string) => {
    assert.equal((await drain(mine)).broken, true, message);
    assert.deepEqual(await nicknames(), ['Olga'], message);
    await theirs.body!.cancel();
    await until(async () => (await nicknames()).length === 0, `${message}: Olga's place was not freed`);
  };
  const grant = (access: string) =>
    post(admin, `/admin/api/file-categories/${categoryId}`, { intent: 'grant', groupId: spectators, access });

  let responses = await both();
  assert.equal((await grant('none')).status, 200);
  await onlyTinaEnds(responses, 'grant withdrawn');
  assert.equal((await grant('download')).status, 200);

  responses = await both();
  const removed = await post(admin, `/admin/api/groups/${spectators}`,
    { intent: 'remove-member', accountId: await accountId('Tina') });
  assert.equal(removed.status, 200, await removed.clone().text());
  await onlyTinaEnds(responses, 'membership removed');
  await sql(`INSERT INTO group_memberships (account_id, group_id) VALUES (${await accountId('Tina')}, ${spectators})`);

  responses = await both();
  const moved = await post(admin, `/files/${id}/manage`, { intent: 'move', categoryId: internal });
  assert.equal(moved.status, 200, await moved.clone().text());
  await onlyTinaEnds(responses, 'file moved');
});

test('Ein stillstehender Download gibt seinen Platz nach der Frist frei.', async (t) => {
  const { as, storeFile, download, nicknames } = await setUp(
    t, { maxPerAccount: 1, bandwidthMb: 20 }, { LEETNET_DOWNLOAD_STALL_SECONDS: '2' },
  );
  const id = await storeFile('Spiel.zip', 400 * megabyte);
  const tina = await as('Tina');
  const stalled = await download(tina, id);
  const read = await download(await as('Olga'), id);
  const reader = read.body!.getReader();
  let reading = true;
  const olga = (async () => {
    while (reading && !(await reader.read()).done);
  })();
  assert.equal((await download(tina, id)).status, 429);

  // Nobody reads Tina's download; Olga's moves and stays.
  await until(async () => (await nicknames()).join() === 'Olga', 'The stalled download was not ended');
  assert.equal((await drain(stalled)).broken, true);
  assert.equal((await download(tina, id)).status, 200);
  reading = false;
  await olga;
  await reader.cancel();
});

test('Ein gedrosselter großer Download belegt Arbeitsspeicher unabhängig von der Dateigröße.', async (t) => {
  const { app, as, storeFile, download } = await setUp(t, { bandwidthMb: 100 }, { NODE_OPTIONS: '--max-old-space-size=128' });
  const size = 300 * megabyte;
  const id = await storeFile('Gross.zip', size);
  const tina = await as('Tina');

  // Resetting the peak to the current size leaves only what the download adds.
  await writeFile(`/proc/${app.pid()}/clear_refs`, '5');
  const before = await peakMemory(app.pid());
  const response = await download(tina, id);
  assert.equal(response.status, 200);
  await sleep(1000);
  assert.deepEqual(await drain(response), { bytes: size, broken: false });
  const grown = await peakMemory(app.pid()) - before;
  assert.ok(grown < size / 3, `The server grew by ${Math.round(grown / megabyte)} MB for a file of ${size / megabyte} MB.`);
});
