-- NULL means the account has not chosen a skin and gets the default skin.
-- The application decides which skin ids exist, so a new skin needs no migration.
ALTER TABLE accounts
    ADD COLUMN skin text CHECK (skin ~ '^[a-z0-9-]{1,40}$');
