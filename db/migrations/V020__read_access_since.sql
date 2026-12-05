-- Since when an account may read a room: a room that becomes readable later counts only messages from then on as
-- unread. Access comes from a group membership and, outside the system room and the admin group, a room grant;
-- both now keep when they were given. Changing the level of a grant keeps its time, removing and granting again
-- starts anew.

-- Existing rows are dated so that no counter changes with this upgrade: a membership gets the account's read
-- baseline, which is already the lower bound of its counters, and a grant the creation of its room, which no
-- message of that room precedes.
ALTER TABLE group_memberships ADD COLUMN joined_at timestamptz;
UPDATE group_memberships m SET joined_at = a.read_baseline_at FROM accounts a WHERE a.id = m.account_id;
ALTER TABLE group_memberships ALTER COLUMN joined_at SET NOT NULL;
ALTER TABLE group_memberships ALTER COLUMN joined_at SET DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE chat_room_grants ADD COLUMN granted_at timestamptz;
UPDATE chat_room_grants g SET granted_at = r.created_at FROM chat_rooms r WHERE r.id = g.room_id;
ALTER TABLE chat_room_grants ALTER COLUMN granted_at SET NOT NULL;
ALTER TABLE chat_room_grants ALTER COLUMN granted_at SET DEFAULT CURRENT_TIMESTAMP;
