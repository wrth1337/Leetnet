-- Tournaments and who takes part in them. Every signed-in account reads them; holders of tournaments.manage lead
-- them. Later migrations add further formats, teams, matches and results.
INSERT INTO actions (key) VALUES ('tournaments.manage')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE tournaments (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
    -- Only formats that work are accepted; a later migration widens the list.
    format text NOT NULL CHECK (format IN ('knockout')),
    -- Whether single accounts or teams take part. Teams arrive with a later migration.
    entry_kind text NOT NULL DEFAULT 'solo' CHECK (entry_kind IN ('solo')),
    max_participants integer NOT NULL CHECK (max_participants BETWEEN 2 AND 64),
    starts_at timestamptz NOT NULL,
    registration_closes_at timestamptz NOT NULL CHECK (registration_closes_at <= starts_at),
    location text CHECK (char_length(location) BETWEEN 1 AND 80),
    game_mode text CHECK (char_length(game_mode) BETWEEN 1 AND 40),
    rules text NOT NULL DEFAULT '' CHECK (char_length(rules) <= 20000),
    -- A cancelled tournament stays readable. Cancelling cannot be undone.
    cancelled_at timestamptz,
    -- Accounts are disabled, never deleted, so the creator stays referenced.
    created_by bigint NOT NULL REFERENCES accounts(id),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- Target of the composite foreign key of the entries.
    UNIQUE (id, entry_kind)
);

-- The list is read in the order of the start.
CREATE INDEX tournaments_starts_at_idx ON tournaments (starts_at, id);

-- One entry is one place in a tournament: today an account, later alternatively a team. The composite foreign key
-- keeps every entry in step with the kind of its tournament, so the kind cannot change once somebody takes part.
CREATE TABLE tournament_entries (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tournament_id bigint NOT NULL,
    entry_kind text NOT NULL,
    account_id bigint REFERENCES accounts(id),
    registered_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tournament_id, entry_kind) REFERENCES tournaments (id, entry_kind) ON DELETE CASCADE,
    CONSTRAINT tournament_entries_holder CHECK ((entry_kind = 'solo') = (account_id IS NOT NULL)),
    -- An account takes part in a tournament at most once.
    UNIQUE (tournament_id, account_id)
);
