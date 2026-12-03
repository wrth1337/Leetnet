-- A post appears in the navigation at most once: NULL means no menu entry, otherwise the time it was added (menu order).
ALTER TABLE posts ADD COLUMN navigation_added_at timestamptz;

CREATE INDEX posts_navigation_idx ON posts (navigation_added_at, id) WHERE navigation_added_at IS NOT NULL;
