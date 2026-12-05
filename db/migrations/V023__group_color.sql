-- Each group has one colour from a fixed palette; the skins decide what it looks like. The same list is in
-- src/domain/group-colors.ts. Existing groups start neutral, except the admin group, which stands out.
ALTER TABLE groups ADD COLUMN color text NOT NULL DEFAULT 'neutral'
    CHECK (color IN ('neutral', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'));

UPDATE groups SET color = 'red' WHERE id IN (SELECT admin_group_id FROM installation);
