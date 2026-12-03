-- An announcement is a post with is_announcement = true. Existing rows are regular posts.
-- withdrawn_at is set when an announcement is taken off the home page; regular posts never carry it.
ALTER TABLE posts ADD COLUMN is_announcement boolean NOT NULL DEFAULT false;
ALTER TABLE posts ADD COLUMN withdrawn_at timestamptz;
ALTER TABLE posts ADD CONSTRAINT posts_withdrawn_only_for_announcements CHECK (is_announcement OR withdrawn_at IS NULL);
ALTER TABLE posts ADD CONSTRAINT posts_announcements_not_in_navigation CHECK (NOT is_announcement OR navigation_added_at IS NULL);

-- Home page query: active announcements, newest first.
CREATE INDEX posts_active_announcements_idx ON posts (created_at DESC, id DESC) WHERE is_announcement AND withdrawn_at IS NULL;
