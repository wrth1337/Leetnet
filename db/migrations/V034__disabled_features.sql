-- Areas an admin has switched off. Everything not listed is on, so the existing installation keeps all of
-- them. The list of areas lives in the application; the database only keeps the keys well-formed.
ALTER TABLE installation
    ADD COLUMN disabled_features text[] NOT NULL DEFAULT '{}'
    CHECK (array_position(disabled_features, NULL) IS NULL
        AND array_position(disabled_features, '') IS NULL
        AND array_to_string(disabled_features, ',') ~ '^([a-z-]+(,[a-z-]+)*)?$');
