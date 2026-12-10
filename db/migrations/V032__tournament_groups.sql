-- Round robin tournaments and group stages followed by a knockout. A round robin is one group without a knockout. A
-- group match is a match with a group number; its round is the matchday, and it may end in a draw. Existing tournaments
-- are all knockouts, so none of the new columns needs a value.
ALTER TABLE tournaments
    DROP CONSTRAINT tournaments_format_check,
    ADD CONSTRAINT tournaments_format_check CHECK (format IN ('knockout', 'round_robin', 'groups')),
    ADD COLUMN group_count smallint CHECK (group_count IN (2, 4, 8)),
    -- How many of each group reach the knockout.
    ADD COLUMN advancing smallint CHECK (advancing IN (1, 2)),
    -- When a leader started the knockout of a group stage.
    ADD COLUMN knockout_started_at timestamptz,
    ADD CONSTRAINT tournaments_group_settings
        CHECK ((format = 'groups') = (group_count IS NOT NULL) AND (group_count IS NULL) = (advancing IS NULL)),
    ADD CONSTRAINT tournaments_knockout_start
        CHECK (knockout_started_at IS NULL OR (format = 'groups' AND started_at IS NOT NULL));

-- Filled at the start of a tournament with groups.
ALTER TABLE tournament_entries
    ADD COLUMN group_number smallint CHECK (group_number BETWEEN 1 AND 8);

ALTER TABLE tournament_matches
    -- Null for a match of a knockout.
    ADD COLUMN group_number smallint CHECK (group_number BETWEEN 1 AND 8),
    DROP CONSTRAINT tournament_matches_round_check,
    -- Sixteen entries play fifteen matchdays; a knockout has at most six rounds.
    ADD CONSTRAINT tournament_matches_round_check
        CHECK (round BETWEEN 1 AND 15 AND (group_number IS NOT NULL OR round <= 6)),
    -- Both opponents of a group match are known from the start.
    ADD CONSTRAINT tournament_matches_group_opponents
        CHECK (group_number IS NULL OR (NOT third_place AND num_nulls(home_entry_id, away_entry_id) = 0)),
    DROP CONSTRAINT tournament_matches_no_draw,
    ADD CONSTRAINT tournament_matches_no_draw CHECK (group_number IS NOT NULL OR home_score <> away_score),
    DROP CONSTRAINT tournament_matches_tournament_id_round_position_third_place_key;

CREATE UNIQUE INDEX tournament_matches_knockout_place_idx
    ON tournament_matches (tournament_id, round, position, third_place) WHERE group_number IS NULL;
CREATE UNIQUE INDEX tournament_matches_group_place_idx
    ON tournament_matches (tournament_id, group_number, round, position) WHERE group_number IS NOT NULL;

-- A report does not know whether its match may end in a draw; the application checks that for each match, and the
-- match itself refuses a drawn result in a knockout.
ALTER TABLE tournament_match_reports
    DROP CONSTRAINT tournament_match_reports_no_draw;

-- The first matchday begins with the tournament.
ALTER TABLE tournament_round_times
    DROP CONSTRAINT tournament_round_times_round_key_check,
    ADD CONSTRAINT tournament_round_times_round_key_check CHECK (
        round_key IN ('round_of_64', 'round_of_32', 'round_of_16', 'quarterfinal', 'semifinal', 'final', 'third_place')
        OR round_key ~ '^matchday_([2-9]|1[0-5])$'
    );
