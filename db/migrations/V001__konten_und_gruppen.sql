CREATE COLLATION login_nickname (
    provider = icu,
    locale = 'und-u-ks-level2',
    deterministic = false
);

CREATE TABLE accounts (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nickname text COLLATE login_nickname NOT NULL UNIQUE,
    first_name text NOT NULL,
    last_name text NOT NULL,
    password_hash text NOT NULL,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
    is_admin boolean NOT NULL DEFAULT false
);

CREATE TABLE groups (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL
);

CREATE TABLE actions (
    key text PRIMARY KEY
);

CREATE TABLE group_memberships (
    account_id bigint REFERENCES accounts(id),
    group_id bigint REFERENCES groups(id),
    PRIMARY KEY (account_id, group_id)
);

CREATE TABLE group_grants (
    group_id bigint REFERENCES groups(id),
    action_key text REFERENCES actions(key),
    PRIMARY KEY (group_id, action_key)
);
