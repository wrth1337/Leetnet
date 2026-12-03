-- Known global actions; later features add their own keys with their own migrations.
INSERT INTO actions (key) VALUES ('posts.publish'), ('announcements.publish')
ON CONFLICT (key) DO NOTHING;

-- Group names are compared case-insensitively, like the Orga reads them.
CREATE UNIQUE INDEX groups_name_unique ON groups (lower(name));
ALTER TABLE groups ADD CONSTRAINT groups_name_length CHECK (length(btrim(name)) BETWEEN 1 AND 80);
