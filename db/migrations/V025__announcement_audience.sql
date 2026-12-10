-- The groups an announcement is addressed to. An announcement without a row is addressed to every signed-in account,
-- so existing announcements stay visible to all. Deleting a group removes its rows; before that, an announcement
-- addressed to this group alone is withdrawn and handed to the admin group, so it never opens up to everyone.
CREATE TABLE announcement_audience (
    announcement_id bigint NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
    group_id bigint NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    PRIMARY KEY (announcement_id, group_id)
);

CREATE INDEX announcement_audience_group_idx ON announcement_audience (group_id);
