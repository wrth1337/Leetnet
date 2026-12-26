-- The tournament form, the dialog for the round times and the settings of the projector view check the version their
-- form loaded, as pages do (V047). Closing the registration counts as a new version of the tournament, because it
-- changes the deadline its form holds.
ALTER TABLE tournaments ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version >= 1);
ALTER TABLE tournaments ADD COLUMN round_times_version integer NOT NULL DEFAULT 1 CHECK (round_times_version >= 1);
ALTER TABLE installation ADD COLUMN screen_version integer NOT NULL DEFAULT 1 CHECK (screen_version >= 1);

-- Who saved last and when. NULL until the first save since this migration; who also after the account was deleted.
-- `updated_at` of a tournament moves with every step of its course, so the form has a time of its own.
ALTER TABLE tournaments ADD COLUMN edited_by bigint REFERENCES accounts(id) ON DELETE SET NULL;
ALTER TABLE tournaments ADD COLUMN edited_at timestamptz;
ALTER TABLE tournaments ADD COLUMN round_times_edited_by bigint REFERENCES accounts(id) ON DELETE SET NULL;
ALTER TABLE tournaments ADD COLUMN round_times_edited_at timestamptz;
ALTER TABLE installation ADD COLUMN screen_edited_by bigint REFERENCES accounts(id) ON DELETE SET NULL;
ALTER TABLE installation ADD COLUMN screen_edited_at timestamptz;

-- Deleting an account looks up the entries it saved. The installation is a single row.
CREATE INDEX tournaments_edited_by_idx ON tournaments (edited_by) WHERE edited_by IS NOT NULL;
CREATE INDEX tournaments_round_times_edited_by_idx ON tournaments (round_times_edited_by) WHERE round_times_edited_by IS NOT NULL;
