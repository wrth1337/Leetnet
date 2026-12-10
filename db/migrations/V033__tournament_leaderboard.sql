-- Leaderboards: no pairings, every participant reports attempts and the best valid one counts. A leaderboard starts
-- with its first attempt and is finished once a leader closes it. Existing tournaments are none, so no row needs a
-- value.
ALTER TABLE tournaments
    DROP CONSTRAINT tournaments_format_check,
    ADD CONSTRAINT tournaments_format_check CHECK (format IN ('knockout', 'round_robin', 'groups', 'leaderboard')),
    -- The highest points or the shortest time wins.
    ADD COLUMN scoring text CHECK (scoring IN ('points', 'time')),
    -- How many attempts each participant has; null means unlimited.
    ADD COLUMN attempt_limit smallint CHECK (attempt_limit BETWEEN 1 AND 10),
    -- When a leader closed the leaderboard; reopening clears it.
    ADD COLUMN closed_at timestamptz,
    -- Only a leaderboard may go without a maximum.
    ALTER COLUMN max_participants DROP NOT NULL,
    ADD CONSTRAINT tournaments_maximum CHECK (format = 'leaderboard' OR max_participants IS NOT NULL),
    ADD CONSTRAINT tournaments_leaderboard_settings CHECK (
        (format = 'leaderboard') = (scoring IS NOT NULL) AND (format = 'leaderboard' OR attempt_limit IS NULL)
    ),
    ADD CONSTRAINT tournaments_leaderboard_closed
        CHECK (closed_at IS NULL OR (format = 'leaderboard' AND started_at IS NOT NULL));

CREATE TABLE tournament_attempts (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tournament_id bigint NOT NULL,
    entry_id bigint NOT NULL,
    -- Points, or a time in hundredths of a second; the application checks the range of the scoring.
    value integer NOT NULL CHECK (value BETWEEN 0 AND 5999999),
    -- Accounts are disabled, never deleted, so everyone named here stays referenced.
    reported_by bigint NOT NULL REFERENCES accounts(id),
    reported_at timestamptz NOT NULL,
    -- Open until a leader decides. Open and accepted attempts count towards the limit, rejected ones do not.
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'rejected')),
    decided_by bigint REFERENCES accounts(id),
    decided_at timestamptz,
    -- Removing an entry takes its attempts with it.
    FOREIGN KEY (entry_id, tournament_id) REFERENCES tournament_entries (id, tournament_id) ON DELETE CASCADE,
    CONSTRAINT tournament_attempts_whole_decision CHECK (
        num_nulls(decided_by, decided_at) IN (0, 2) AND (status = 'open') = (decided_at IS NULL)
    )
);

-- Attempts are read by tournament and counted by entry.
CREATE INDEX tournament_attempts_entry_idx ON tournament_attempts (tournament_id, entry_id);
