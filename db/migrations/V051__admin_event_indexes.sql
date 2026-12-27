-- The log view lists the newest entries first and filters by actor, kind of target and time.
-- The index on the actor still serves the deletion of an account.
DROP INDEX admin_events_actor_id_idx;
CREATE INDEX admin_events_actor_idx ON admin_events (actor_id, id);
CREATE INDEX admin_events_target_kind_idx ON admin_events (target_kind, id);
CREATE INDEX admin_events_created_at_idx ON admin_events (created_at);
-- The filter by person lists deleted actors and "no person" without reading the whole log.
CREATE INDEX admin_events_without_account_idx ON admin_events (actor_name) WHERE actor_id IS NULL;

-- What the text search looks at. As a column it has statistics, so a frequent word is read from the newest entry on.
ALTER TABLE admin_events ADD COLUMN search_text text NOT NULL
  GENERATED ALWAYS AS (coalesce(actor_name || ' ', '') || action || ' ' || summary) STORED;
