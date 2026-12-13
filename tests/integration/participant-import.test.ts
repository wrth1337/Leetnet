import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

type Plan = { line: number; nickname: string | null; errors: string[] }[];
type Created = { partyName: string; accounts: { nickname: string; password: string; seat: string | null }[] };

test('Admins importieren Konten ganz oder gar nicht; Teilnehmer dürfen das nicht.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Teilnehmer-Test-123');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Gast', 'Gast', 'Beispiel', '${hash}'), ('mmuster', 'Moritz', 'Muster', '${hash}')`);
  await installation.sql("INSERT INTO groups (name) VALUES ('Orga'), ('Helfer')");

  const cookieFor = async (nickname: string, password: string) => {
    const response = await login(nickname, password);
    assert.equal(response.status, 303);
    return response.headers.get('set-cookie')!.split(';', 1)[0]!;
  };
  const guest = await cookieFor('Gast', 'Teilnehmer-Test-123');
  const admin = await cookieFor('Admin', 'Admin-Test-123');

  const send = (cookie: string | null, intent: string, csv: string) => request('/admin/api/participants/import', {
    method: 'POST',
    headers: { ...(cookie ? { Cookie: cookie } : {}), Origin: origin },
    body: new URLSearchParams({ intent, csv }),
  });
  const accountCount = () => installation.sql('SELECT count(*) FROM accounts');
  const before = await accountCount();
  const csv = 'Vorname;Nachname;Platz;Gruppen\r\nMax;Muster;B12;orga,Helfer\r\nMia;Muster;;\r\nJörg;Müller;B13;Teilnehmer\r\n';

  for (const intent of ['preview', 'create']) {
    assert.equal((await send(guest, intent, csv)).status, 403);
    assert.equal((await send(null, intent, csv)).status, 401);
  }
  assert.equal(await accountCount(), before);

  const preview = await send(admin, 'preview', csv);
  assert.equal(preview.status, 200);
  assert.deepEqual(((await preview.json()) as { plan: Plan }).plan.map((row) => row.nickname), ['MMuster2', 'MMuster3', 'JMüller']);
  assert.equal(await accountCount(), before);

  // One faulty line, and not a single account is created.
  const faulty = await send(admin, 'create', 'Vorname;Nachname;Gruppen\nGut;Eins;\nSchlecht;Zwei;Gibtsnicht\n');
  assert.equal(faulty.status, 422);
  assert.deepEqual(((await faulty.json()) as { plan: Plan }).plan.map((row) => row.errors), [[], ['Unbekannte Gruppe „Gibtsnicht“']]);
  const unreadable = await send(admin, 'create', 'Vorname;Nachname;Alter\nA;B;3\n');
  assert.equal(unreadable.status, 422);
  assert.match(((await unreadable.json()) as { error: string }).error, /Unbekannte Spalte/);
  assert.equal(await accountCount(), before);

  // Names follow the same rule as everywhere; a nickname that would look like a taken one gets a number.
  const spoofed = await send(admin, 'preview', 'Vorname;Nachname\nMax\u200f;Muster\n\u0421;\u043e\u0441\u0430\nＡ;lpha\n');
  const spoofedPlan = ((await spoofed.json()) as { plan: Plan }).plan;
  assert.deepEqual(spoofedPlan.map((row) => row.errors), [['Vorname enthält unsichtbare Zeichen oder mischt verschiedene Alphabete'], [], []]);
  assert.equal(spoofedPlan[2]!.nickname, 'Alpha');

  // A group disappears between preview and creation.
  await installation.sql("DELETE FROM groups WHERE name = 'Helfer'");
  assert.equal((await send(admin, 'create', csv)).status, 422);
  assert.equal(await accountCount(), before);
  await installation.sql("INSERT INTO groups (name) VALUES ('Helfer')");

  // A write that fails in the middle of the transaction leaves nothing behind.
  await installation.sql(`CREATE FUNCTION reject_third() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.first_name = 'Jörg' THEN RAISE EXCEPTION 'rejected'; END IF; RETURN NEW; END $$`);
  await installation.sql('CREATE TRIGGER reject_third BEFORE INSERT ON accounts FOR EACH ROW EXECUTE FUNCTION reject_third()');
  assert.equal((await send(admin, 'create', csv)).status, 500);
  assert.equal(await accountCount(), before);
  await installation.sql('DROP TRIGGER reject_third ON accounts');

  // The browser gives up while the accounts are being written: nobody would see the passwords, so none stay.
  // The lock holds the import back at its first insert until the request is gone.
  const locked = installation.sql('BEGIN; LOCK TABLE accounts IN EXCLUSIVE MODE; SELECT pg_sleep(5); COMMIT');
  const waiting = () => installation.sql(`SELECT count(*) FROM pg_stat_activity
    WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%INSERT INTO accounts%'
      AND pid <> pg_backend_pid()`);
  const abort = new AbortController();
  // fetch() itself, because request() brings a signal of its own.
  const aborted = assert.rejects(fetch(new URL('/admin/api/participants/import', origin), {
    method: 'POST', signal: abort.signal, headers: { Cookie: admin, Origin: origin },
    body: new URLSearchParams({ intent: 'create', csv }),
  }), { name: 'AbortError' });
  for (let tries = 0; await waiting() === '0'; tries += 1) {
    assert.ok(tries < 80, 'The import never reached its first insert.');
    await delay(50);
  }
  abort.abort();
  await aborted;
  await locked;
  // The import goes on after the lock is gone; give it time to finish or roll back.
  await delay(1_000);
  assert.equal(await accountCount(), before);

  // A nickname that was free in the preview is taken before the creation.
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('MMuster2', 'Schon', 'Da', '${hash}')`);
  const response = await send(admin, 'create', csv);
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const created = (await response.json()) as Created;
  assert.deepEqual(created.accounts.map((account) => [account.nickname, account.seat]),
    [['MMuster3', 'B12'], ['MMuster4', null], ['JMüller', 'B13']]);
  assert.equal(new Set(created.accounts.map((account) => account.password)).size, 3);

  assert.equal(await installation.sql(`SELECT a.nickname, coalesce(a.seat, '-'),
      (SELECT string_agg(g.name, ',' ORDER BY g.name) FROM group_memberships m JOIN groups g ON g.id = m.group_id WHERE m.account_id = a.id)
    FROM accounts a WHERE a.nickname IN ('MMuster3', 'MMuster4', 'JMüller') ORDER BY a.id`),
  'MMuster3|B12|Helfer,Orga,Teilnehmer\nMMuster4|-|Teilnehmer\nJMüller|B13|Teilnehmer');
  for (const account of created.accounts) {
    await cookieFor(account.nickname, account.password);
  }

  // A nickname is taken while the transaction runs: it rolls back as a whole and runs again. The sequence keeps
  // counting across the rollback, so only the first attempt fails.
  await installation.sql('CREATE SEQUENCE second_row_attempts');
  await installation.sql(`CREATE FUNCTION collide_once() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.first_name = 'Zweite' THEN
        IF nextval('second_row_attempts') = 1 THEN RAISE unique_violation; END IF;
      END IF;
      RETURN NEW;
    END $$`);
  await installation.sql('CREATE TRIGGER collide_once BEFORE INSERT ON accounts FOR EACH ROW EXECUTE FUNCTION collide_once()');
  const retried = await send(admin, 'create', 'Vorname;Nachname\nErste;Zeile\nZweite;Zeile\n');
  assert.equal(retried.status, 201);
  assert.deepEqual(((await retried.json()) as Created).accounts.map((account) => account.nickname), ['EZeile', 'ZZeile']);
  assert.equal(await installation.sql('SELECT last_value FROM second_row_attempts'), '2');
  assert.equal(await installation.sql("SELECT count(*) FROM accounts WHERE last_name = 'Zeile'"), '2');
});
