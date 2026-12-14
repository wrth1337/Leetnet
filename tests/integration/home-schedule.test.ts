// Loads the section of the home page inside the test process, so the test decides what time it is.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBerlinLocalTime } from '../../src/domain/schedule';
import { getDatabasePool } from '../../src/server/database';
import { loadHomeSchedule } from '../../src/server/schedule';
import { copiedDatabase } from '../fixtures/web-app';

test('From the programme the home page shows what is running, what comes next and the rest of today.', async (t) => {
  const { installation: { sql }, database, drop } = await copiedDatabase('Admin-Test-123');
  Object.assign(process.env, database);
  const pool = getDatabasePool();
  t.after(async () => {
    await pool.end();
    await drop();
  });
  const at = (local: string) => parseBerlinLocalTime(local)!;
  const load = async (local: string) => {
    const { total, today } = await loadHomeSchedule('de', at(local));
    return { total, shown: today.map((entry) => [entry.title, entry.time, entry.until, entry.running]) };
  };

  assert.deepEqual(await load('2026-12-11T18:30'), { total: 0, shown: [] });

  await sql(`
    INSERT INTO schedule_items (title, starts_at, ends_at, location, author_id)
    SELECT v.title, v.starts_at::timestamp AT TIME ZONE 'Europe/Berlin', v.ends_at::timestamp AT TIME ZONE 'Europe/Berlin',
           v.location, a.id
    FROM accounts a, (VALUES
      ('Nachtlauf', '2026-12-12 22:00', '2026-12-13 02:00', NULL),
      ('Aufbau', '2026-12-11 14:00', '2026-12-11 16:00', NULL),
      ('Turnier', '2026-12-11 18:00', '2026-12-11 22:00', 'Halle'),
      ('Pizza', '2026-12-11 18:15', NULL, 'Foyer'),
      ('Quiz', '2026-12-11 20:00', NULL, NULL),
      ('Film', '2026-12-11 23:00', NULL, NULL),
      ('Frühstück', '2026-12-12 09:00', NULL, NULL)
    ) AS v(title, starts_at, ends_at, location)
    WHERE a.nickname = 'Admin'
  `);

  // Both running items, then what follows today; what is over and what is tomorrow are left out.
  assert.deepEqual(await load('2026-12-11T18:30'), {
    total: 7,
    shown: [
      ['Turnier', '18:00', '22:00', true],
      ['Pizza', '18:15', null, true],
      ['Quiz', '20:00', null, false],
      ['Film', '23:00', null, false],
    ],
  });
  const { now, next } = await loadHomeSchedule('de', at('2026-12-11T18:30'));
  assert.deepEqual(now, { titles: 'Turnier · Pizza', detail: 'Halle und Foyer', href: '/schedule' });
  assert.deepEqual(next, { time: '20:00', startsIn: 'in 2 Std.', title: 'Quiz', location: null, href: '/schedule' });

  // Late in the day the next item is tomorrow and says so.
  assert.deepEqual((await loadHomeSchedule('de', at('2026-12-12T23:30'))).next, null);
  assert.deepEqual((await loadHomeSchedule('de', at('2026-12-11T23:30'))).next,
    { time: 'Sa. 09:00', startsIn: 'in 10 Std.', title: 'Frühstück', location: null, href: '/schedule' });

  // After midnight an item that started yesterday still runs.
  assert.deepEqual((await load('2026-12-13T01:00')).shown, [['Nachtlauf', '22:00', '02:00', true]]);

  // Everything over is not the same as nothing entered.
  assert.deepEqual(await load('2026-12-13T03:00'), { total: 7, shown: [] });
});
