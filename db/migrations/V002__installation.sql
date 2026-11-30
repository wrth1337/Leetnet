CREATE TABLE installation (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    initial_admin_id bigint NOT NULL REFERENCES accounts(id),
    participant_group_id bigint NOT NULL REFERENCES groups(id)
);
