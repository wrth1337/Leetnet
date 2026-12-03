-- A post belongs to exactly one author. Accounts are only deactivated, so the author stays referenceable.
CREATE TABLE posts (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    author_id bigint NOT NULL REFERENCES accounts(id),
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
    body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 20000),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX posts_author_idx ON posts (author_id);
