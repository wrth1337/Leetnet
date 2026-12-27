-- The log of administrative actions: who did what, when. Technical and in English; written in the transaction of the
-- action itself (src/server/admin-events.ts). Backups and restores are written by their scripts, without an actor.
CREATE TABLE admin_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- Without an account: the actor was deleted (the name stays) or the action came from the command line (no name).
  actor_id bigint REFERENCES accounts(id) ON DELETE SET NULL,
  actor_name text,
  action text NOT NULL CHECK (action ~ '^[a-z]+(-[a-z]+)*\.[a-z]+(-[a-z]+)*$'),
  -- The target may be in any table and is often deleted by the action, so there is no foreign key.
  target_kind text NOT NULL CHECK (target_kind <> ''),
  target_id bigint,
  target_name text,
  summary text NOT NULL CHECK (summary <> ''),
  -- Small facts such as an old and a new name. Never passwords, message texts or page contents.
  details jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(details) = 'object' AND char_length(details::text) <= 2000),
  CHECK (actor_id IS NULL OR actor_name IS NOT NULL)
);

-- Deleting an account looks up its entries.
CREATE INDEX admin_events_actor_id_idx ON admin_events (actor_id) WHERE actor_id IS NOT NULL;
