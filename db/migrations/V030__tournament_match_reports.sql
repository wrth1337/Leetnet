-- Reported results: one side of a match reports the score, the other confirms or disputes it. A report on a decided
-- match is the one that was confirmed; a result entered by a leader removes the report.
CREATE TABLE tournament_match_reports (
    -- At most one report per match.
    match_id bigint PRIMARY KEY REFERENCES tournament_matches(id) ON DELETE CASCADE,
    -- The side that reported. Who acts for a side is derived: the account of the entry or the captain of its team.
    side text NOT NULL CHECK (side IN ('home', 'away')),
    -- Accounts are disabled, never deleted, so everyone named here stays referenced.
    reported_by bigint NOT NULL REFERENCES accounts(id),
    home_score smallint NOT NULL CHECK (home_score BETWEEN 0 AND 999),
    away_score smallint NOT NULL CHECK (away_score BETWEEN 0 AND 999),
    -- Counts every change, so an answer holds only for the report that was shown.
    revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
    reported_at timestamptz NOT NULL,
    disputed_by bigint REFERENCES accounts(id),
    disputed_at timestamptz,
    dispute_reason text CHECK (char_length(dispute_reason) BETWEEN 1 AND 200),
    -- The read state of the one recipient. Unread while read_by is not the current recipient, so a changed report
    -- and a new captain see it as new.
    read_by bigint REFERENCES accounts(id),
    read_at timestamptz,
    CONSTRAINT tournament_match_reports_no_draw CHECK (home_score <> away_score),
    CONSTRAINT tournament_match_reports_whole_dispute CHECK (
        num_nulls(disputed_by, disputed_at) IN (0, 2) AND (dispute_reason IS NULL OR disputed_at IS NOT NULL)
    ),
    CONSTRAINT tournament_match_reports_whole_read CHECK (num_nulls(read_by, read_at) IN (0, 2))
);
