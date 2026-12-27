-- The time zone of the event, an IANA name set by the installer or by admins. All times are shown and entered in it.
-- The existing installation keeps what the application used so far. The application checks the name.
ALTER TABLE installation
    ADD COLUMN time_zone text NOT NULL DEFAULT 'Europe/Berlin'
        CHECK (char_length(time_zone) BETWEEN 1 AND 64);
