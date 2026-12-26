-- Programme items and announcements check the version their form loaded, as pages do (V047). The version counts the
-- saves of the form; for an announcement closing its poll counts too, withdrawing and restoring do not.
ALTER TABLE announcements ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version >= 1);
ALTER TABLE schedule_items ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version >= 1);

-- Who saved last. NULL for an entry not saved since this migration and after the account was deleted.
ALTER TABLE announcements ADD COLUMN updated_by bigint REFERENCES accounts(id) ON DELETE SET NULL;
ALTER TABLE schedule_items ADD COLUMN updated_by bigint REFERENCES accounts(id) ON DELETE SET NULL;

-- Deleting an account looks up the entries it saved.
CREATE INDEX announcements_updated_by_idx ON announcements (updated_by) WHERE updated_by IS NOT NULL;
CREATE INDEX schedule_items_updated_by_idx ON schedule_items (updated_by) WHERE updated_by IS NOT NULL;
