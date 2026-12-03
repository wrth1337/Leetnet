-- Membership in the default group "Admin" becomes the only source of admin status.
ALTER TABLE installation ADD COLUMN admin_group_id bigint REFERENCES groups(id);

-- An existing group of the same name is taken over; otherwise it is created when there is something to migrate.
-- Before the first initialization the application creates the group itself.
INSERT INTO groups (name)
SELECT 'Admin'
WHERE NOT EXISTS (SELECT 1 FROM groups WHERE lower(name) = 'admin')
  AND (EXISTS (SELECT 1 FROM installation) OR EXISTS (SELECT 1 FROM accounts WHERE is_admin));

-- Every former admin and the built-in admin become members.
INSERT INTO group_memberships (account_id, group_id)
SELECT a.id, g.id
FROM accounts a CROSS JOIN groups g
WHERE lower(g.name) = 'admin'
  AND (a.is_admin OR a.id IN (SELECT initial_admin_id FROM installation))
ON CONFLICT DO NOTHING;

UPDATE installation SET admin_group_id = (SELECT id FROM groups WHERE lower(name) = 'admin');

-- A taken-over group grants admin status from now on, so only former admins stay members.
DELETE FROM group_memberships m USING installation i, accounts a
WHERE m.group_id = i.admin_group_id AND a.id = m.account_id
  AND NOT a.is_admin AND a.id <> i.initial_admin_id;
-- The admin group holds every right implicitly; single grants would be dead, unchangeable rows.
DELETE FROM group_grants WHERE group_id IN (SELECT admin_group_id FROM installation);

ALTER TABLE installation ALTER COLUMN admin_group_id SET NOT NULL;
ALTER TABLE installation ADD CONSTRAINT installation_distinct_default_groups
    CHECK (admin_group_id <> participant_group_id);
-- The built-in admin can never leave the admin group, not even through concurrent requests.
ALTER TABLE installation ADD CONSTRAINT installation_initial_admin_membership
    FOREIGN KEY (initial_admin_id, admin_group_id) REFERENCES group_memberships (account_id, group_id);

-- No second source of admin status remains.
ALTER TABLE accounts DROP COLUMN is_admin;
