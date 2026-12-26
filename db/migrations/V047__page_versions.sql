-- Saving a page checks the version the editor loaded, so a second editor never overwrites the first one unnoticed
-- (v0.12). The version counts the saves in the editor; menu entry and order do not change it.
ALTER TABLE pages ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version >= 1);

-- Who saved last. NULL for a page not saved since this migration and after the account was deleted.
ALTER TABLE pages ADD COLUMN updated_by bigint REFERENCES accounts(id) ON DELETE SET NULL;

-- Deleting an account looks up the pages it saved.
CREATE INDEX pages_updated_by_idx ON pages (updated_by) WHERE updated_by IS NOT NULL;
