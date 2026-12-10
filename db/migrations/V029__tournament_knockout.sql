-- Knockout tournaments can be drawn, started and played: the seeding on the entries, the matches and the times
-- announced per round. A tournament is running once it has started and finished once none of its matches is
-- without a result; neither is stored.
ALTER TABLE tournaments
    -- Existing tournaments have no match for third place.
    ADD COLUMN third_place boolean NOT NULL DEFAULT false,
    -- How many entries the last draw covered. The seeding counts only while exactly that many entries all have a seed.
    ADD COLUMN drawn_entries smallint CHECK (drawn_entries BETWEEN 1 AND 64),
    ADD COLUMN started_at timestamptz;

ALTER TABLE tournament_entries
    ADD COLUMN seed smallint CHECK (seed BETWEEN 1 AND 64),
    -- Checked at the commit, because moving an entry swaps two seeds.
    ADD CONSTRAINT tournament_entries_one_per_seed UNIQUE (tournament_id, seed) DEFERRABLE INITIALLY DEFERRED,
    -- Target of the composite foreign keys of the matches, so no match points at an entry of another tournament.
    ADD CONSTRAINT tournament_entries_in_tournament UNIQUE (id, tournament_id);

-- A bye is no match: the entry stands in the second round from the start. An entry with a match cannot be deleted.
CREATE TABLE tournament_matches (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tournament_id bigint NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    round smallint NOT NULL CHECK (round BETWEEN 1 AND 6),
    -- The place in the bracket within the round, counted from the top, also over byes.
    position smallint NOT NULL CHECK (position BETWEEN 0 AND 31),
    third_place boolean NOT NULL DEFAULT false,
    home_entry_id bigint,
    away_entry_id bigint,
    home_score smallint CHECK (home_score BETWEEN 0 AND 999),
    away_score smallint CHECK (away_score BETWEEN 0 AND 999),
    -- Accounts are disabled, never deleted, so whoever entered the result stays referenced.
    decided_by bigint REFERENCES accounts(id),
    decided_at timestamptz,
    FOREIGN KEY (home_entry_id, tournament_id) REFERENCES tournament_entries (id, tournament_id),
    FOREIGN KEY (away_entry_id, tournament_id) REFERENCES tournament_entries (id, tournament_id),
    CONSTRAINT tournament_matches_two_opponents CHECK (home_entry_id <> away_entry_id),
    CONSTRAINT tournament_matches_whole_result CHECK (
        num_nulls(home_score, away_score, decided_by, decided_at) IN (0, 4)
        AND (decided_at IS NULL OR num_nulls(home_entry_id, away_entry_id) = 0)
    ),
    CONSTRAINT tournament_matches_no_draw CHECK (home_score <> away_score),
    UNIQUE (tournament_id, round, position, third_place)
);

-- A time belongs to the name of a round, not to its number, so "final at 22:00" holds for any number of entries.
CREATE TABLE tournament_round_times (
    tournament_id bigint NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    round_key text NOT NULL CHECK (round_key IN
        ('round_of_64', 'round_of_32', 'round_of_16', 'quarterfinal', 'semifinal', 'final', 'third_place')),
    starts_at timestamptz NOT NULL,
    PRIMARY KEY (tournament_id, round_key)
);
