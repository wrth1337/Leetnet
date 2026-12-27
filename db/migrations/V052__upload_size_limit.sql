-- The largest file one upload may bring, set by admins, in decimal megabytes. 0: no limit of its own, only the free
-- storage without its reserve counts. The existing installation takes the default.
ALTER TABLE installation
    ADD COLUMN upload_max_file_mb integer NOT NULL DEFAULT 0
        CHECK (upload_max_file_mb BETWEEN 0 AND 10000000);
