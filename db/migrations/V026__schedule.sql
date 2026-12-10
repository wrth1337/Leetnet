-- The programme of the event. Items are maintained by holders of schedule.manage and read by every signed-in
-- account. Nothing refers to an item yet, so deleting one removes it.
INSERT INTO actions (key) VALUES ('schedule.manage')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE schedule_items (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
    starts_at timestamptz NOT NULL,
    ends_at timestamptz CHECK (ends_at >= starts_at),
    location text CHECK (char_length(location) BETWEEN 1 AND 80),
    description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
    -- Accounts are disabled, never deleted, so the author stays referenced.
    author_id bigint NOT NULL REFERENCES accounts(id),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- The programme is always read in the order of its start.
CREATE INDEX schedule_items_starts_at_idx ON schedule_items (starts_at, id);
