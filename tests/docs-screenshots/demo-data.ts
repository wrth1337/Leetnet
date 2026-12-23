// What the documentation screenshots need beyond the demo party of tests/demo/: an upload that is under way, file sizes
// as real patches have them, the read state to return to and the fixed time of the pictures.
import type { Language } from '../../src/domain/i18n/languages';

// A Saturday afternoon. It has to lie ahead of the real clock: the database keeps its own time, and a registration
// that is open at the party would otherwise count as closed.
export const demoNow = '2030-06-15T15:40:00+02:00';

// Runs after the demo party was filled relative to `filledAt`. The next to last statement moves every timestamp from
// that time to the demo time.
export function demoData(language: Language, filledAt: Date): string {
  const name = language === 'de' ? 'replay-halbfinale.mp4' : 'replay-semifinal.mp4';
  const base = `timestamptz '${filledAt.toISOString()}'`;

  return `
UPDATE files SET size_bytes = v.size FROM (VALUES
  ('ut2004-patch-3369.zip', 214748364::bigint), ('cs16-mappack-coldoak.zip', 486539264), ('aoe2-scenarios.zip', 18874368),
  ('openttd-14.zip', 62914560)
) AS v(name, size) WHERE files.name = v.name;
INSERT INTO upload_sessions (account_id, category_id, file_name, mime_type, storage_key, source_last_modified, declared_size, received_bytes)
SELECT 2, id, '${name}', 'video/mp4', gen_random_uuid(), ${base}, 1610612736, 1020054732
FROM file_categories WHERE name = 'Patches & Maps';

DO $$
DECLARE shift interval := timestamptz '${demoNow}' - ${base}; target record;
BEGIN
  FOR target IN
    SELECT c.table_name, string_agg(format('%I = %I + $1', c.column_name, c.column_name), ', ') AS assignments
    FROM information_schema.columns c JOIN information_schema.tables t USING (table_schema, table_name)
    WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE' AND c.data_type = 'timestamp with time zone'
      AND c.table_name <> 'flyway_schema_history'
    GROUP BY c.table_name
  LOOP
    EXECUTE format('UPDATE %I SET %s', target.table_name, target.assignments) USING shift;
  END LOOP;
END $$;
-- Opening a chat reads it, so every picture starts from this copy.
CREATE TABLE demo_read_states AS SELECT * FROM chat_read_states;
`;
}
