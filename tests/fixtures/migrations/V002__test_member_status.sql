ALTER TABLE migration_test_members ADD COLUMN status text;

UPDATE migration_test_members SET status = 'active';

ALTER TABLE migration_test_members ALTER COLUMN status SET NOT NULL;
