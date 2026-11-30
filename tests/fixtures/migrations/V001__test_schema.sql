CREATE TABLE migration_test_groups (
    id integer PRIMARY KEY,
    name text NOT NULL UNIQUE
);

CREATE TABLE migration_test_members (
    id integer PRIMARY KEY,
    group_id integer NOT NULL REFERENCES migration_test_groups(id)
);
