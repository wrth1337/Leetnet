-- A comment belongs to exactly one announcement and one author. Deleting the announcement removes its comments.
-- Accounts are only deactivated, so the author stays referenceable and an account with comments cannot be deleted.
CREATE TABLE announcement_comments (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    announcement_id bigint NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
    author_id bigint NOT NULL REFERENCES accounts(id),
    body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 1000),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Comments of one announcement in chronological order, also used for the counts on the home page.
CREATE INDEX announcement_comments_announcement_idx ON announcement_comments (announcement_id, created_at, id);
CREATE INDEX announcement_comments_author_idx ON announcement_comments (author_id);
