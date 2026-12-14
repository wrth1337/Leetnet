// Loads the section of the home page inside the test process, so the test decides what time it is.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBerlinLocalTime } from '../../src/domain/schedule';
import { getDatabasePool } from '../../src/server/database';
import { loadHomeSchedule } from '../../src/server/schedule';
import { copiedDatabase } from '../fixtures/web-app';

test('From the programme the home page shows what is running and the next three items.', async (t) => {
  const { installation: { sql }, database, drop } = await copiedDatabase('Admin-Test-123');
  Object.assign(process.env, database);
  const pool = getDatabasePool();
  t.after(async () => {
    await pool.end();
    await drop();
  });
  const at = (local: string) => parseBerlinLocalTime(local)!;
  const load = async (local: string) => {
    const { total, entries } = await loadHomeSchedule('de', at(local));
    return { total, shown: entries.map((entry) => [entry.title, entry.time, entry.running]) };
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

  // Both running items, then three of the four that follow; what is over is gone.
  assert.deepEqual(await load('2026-12-11T18:30'), {
    total: 7,
    shown: [
      ['Turnier', '18:00–22:00', true],
      ['Pizza', '18:15', true],
      ['Quiz', '20:00', false],
      ['Film', '23:00', false],
      ['Frühstück', 'Sa. 09:00', false],
    ],
  });
  assert.equal((await loadHomeSchedule('de', at('2026-12-11T18:30'))).entries[0]!.location, 'Halle');

  // After midnight an item that started yesterday still runs and says on which day it started.
  assert.deepEqual((await load('2026-12-13T01:00')).shown, [['Nachtlauf', 'Sa. 22:00 – So. 02:00', true]]);

  // Everything over is not the same as nothing entered.
  assert.deepEqual(await load('2026-12-13T03:00'), { total: 7, shown: [] });
});
