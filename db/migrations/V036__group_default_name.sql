-- The two default groups show their name in the language of the viewer for as long as nobody renamed them.
-- The mark goes out when the group is renamed; the group itself is still recognised by the installation, never by name.
ALTER TABLE groups ADD COLUMN default_name boolean NOT NULL DEFAULT false;

-- The admin group cannot be renamed, so it always carries the default name. The participant group only does while it
-- still has the name the application gave it.
UPDATE groups SET default_name = true WHERE id = (SELECT admin_group_id FROM installation);
UPDATE groups SET default_name = true
WHERE id = (SELECT participant_group_id FROM installation) AND name = 'Teilnehmer';
