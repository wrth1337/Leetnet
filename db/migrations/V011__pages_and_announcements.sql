-- Pages and announcements leave the shared table posts: pages get a menu entry (and later a parent page),
-- announcements get withdrawal (and later comments). Every row keeps its id.

-- One id space for both kinds: an id names at most one page or announcement, so an old /posts/<id> address
-- resolves to exactly one new address, also for ids created after this migration.
CREATE SEQUENCE content_ids AS bigint;
SELECT setval('content_ids', COALESCE((SELECT max(id) FROM posts), 1), (SELECT count(*) > 0 FROM posts));

-- A page belongs to exactly one author. Accounts are only deactivated, so the author stays referenceable
-- and an account with pages cannot be deleted.
CREATE TABLE pages (
    id bigint PRIMARY KEY DEFAULT nextval('content_ids'),
    author_id bigint NOT NULL REFERENCES accounts(id),
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
    body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 20000),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- NULL means no menu entry, otherwise the time it was added (menu order).
    navigation_added_at timestamptz
);

CREATE INDEX pages_author_idx ON pages (author_id);
CREATE INDEX pages_navigation_idx ON pages (navigation_added_at, id) WHERE navigation_added_at IS NOT NULL;

CREATE TABLE announcements (
    id bigint PRIMARY KEY DEFAULT nextval('content_ids'),
    author_id bigint NOT NULL REFERENCES accounts(id),
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
    body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 20000),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- Set when the announcement is taken off the home page; it keeps its address.
    withdrawn_at timestamptz
);

CREATE INDEX announcements_author_idx ON announcements (author_id);
-- Home page query: active announcements, newest first.
CREATE INDEX announcements_active_idx ON announcements (created_at DESC, id DESC) WHERE withdrawn_at IS NULL;

INSERT INTO pages (id, author_id, title, body, created_at, updated_at, navigation_added_at)
SELECT id, author_id, title, body, created_at, updated_at, navigation_added_at FROM posts WHERE NOT is_announcement;

INSERT INTO announcements (id, author_id, title, body, created_at, updated_at, withdrawn_at)
SELECT id, author_id, title, body, created_at, updated_at, withdrawn_at FROM posts WHERE is_announcement;

DROP TABLE posts;

-- The right to publish pages keeps every existing grant under its new key. The new key cannot exist yet;
-- if it does, the migration fails instead of guessing how to merge two grants of one group.
INSERT INTO actions (key) VALUES ('pages.publish');
UPDATE group_grants SET action_key = 'pages.publish' WHERE action_key = 'posts.publish';
DELETE FROM actions WHERE key = 'posts.publish';
