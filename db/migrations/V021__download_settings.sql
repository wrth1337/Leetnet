-- Limits for large downloads, set by admins. Sizes are decimal megabytes, as the app shows them.
-- The existing installation takes the defaults.
ALTER TABLE installation
    ADD COLUMN download_bandwidth_mb integer NOT NULL DEFAULT 80
        CHECK (download_bandwidth_mb BETWEEN 1 AND 10000),
    ADD COLUMN download_max_per_account integer NOT NULL DEFAULT 2
        CHECK (download_max_per_account BETWEEN 1 AND 20),
    -- Files below this size run at once, unthrottled and uncounted; 0 counts every file.
    ADD COLUMN download_free_below_mb integer NOT NULL DEFAULT 50
        CHECK (download_free_below_mb BETWEEN 0 AND 1000000);
