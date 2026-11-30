ALTER TABLE installation
    ADD COLUMN party_name text NOT NULL DEFAULT 'LANtern'
    CHECK (length(btrim(party_name)) BETWEEN 1 AND 120);
