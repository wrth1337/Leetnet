import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startInstalledWebApp } from '../fixtures/web-app';

// Without an index, deleting or changing a referenced row reads the whole referencing table. An index serves a foreign
// key if its first column is one of the key's columns: for a composite key that narrows the search enough, such as the
// tournament of (tournament_id, entry_kind). A partial index counts if it only leaves out rows without that reference.
const unindexed = `
  SELECT COALESCE(string_agg(format('%s(%s)', k.conrelid::regclass, k.columns), ', ' ORDER BY k.conrelid::regclass::text, k.columns), '')
  FROM (
    SELECT c.conrelid, c.conkey, string_agg(a.attname, ', ' ORDER BY a.attnum) AS columns
    FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
    GROUP BY c.oid, c.conrelid, c.conkey
  ) k
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_index i JOIN pg_attribute lead ON lead.attrelid = i.indrelid AND lead.attnum = i.indkey[0]
    WHERE i.indrelid = k.conrelid AND i.indisvalid AND lead.attnum = ANY (k.conkey)
      AND (i.indpred IS NULL OR pg_get_expr(i.indpred, i.indrelid) = format('(%I IS NOT NULL)', lead.attname))
  )`;

test('Every foreign key has an index on its columns.', async (t) => {
  const { installation: { sql } } = await startInstalledWebApp(t, 'Admin-Test-123');
  assert.equal(await sql(unindexed), '', 'Add an index in a new migration for each of these foreign keys');
});
