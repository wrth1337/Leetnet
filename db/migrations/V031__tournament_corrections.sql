-- Leaders correct results and let entries drop out after the start. A match is then decided by a played score or by a
-- walkover: the side that moves on without playing, or 'none' if nobody is left. Existing results are all played and
-- nobody has dropped out, so no row needs a value.
ALTER TABLE tournament_entries
    -- Accounts are disabled, never deleted, so whoever let the entry drop out stays referenced.
    ADD COLUMN withdrawn_by bigint REFERENCES accounts(id),
    ADD COLUMN withdrawn_at timestamptz,
    ADD CONSTRAINT tournament_entries_whole_withdrawal CHECK (num_nulls(withdrawn_by, withdrawn_at) IN (0, 2));

ALTER TABLE tournament_matches
    ADD COLUMN walkover text CHECK (walkover IN ('home', 'away', 'none')),
    DROP CONSTRAINT tournament_matches_whole_result,
    ADD CONSTRAINT tournament_matches_whole_result CHECK (
        num_nulls(home_score, away_score) IN (0, 2)
        AND num_nulls(decided_by, decided_at) IN (0, 2)
        AND (decided_at IS NOT NULL) = (home_score IS NOT NULL OR walkover IS NOT NULL)
        AND (home_score IS NULL OR (walkover IS NULL AND num_nulls(home_entry_id, away_entry_id) = 0))
    ),
    ADD CONSTRAINT tournament_matches_walkover_side CHECK (
        (walkover IS DISTINCT FROM 'home' OR home_entry_id IS NOT NULL)
        AND (walkover IS DISTINCT FROM 'away' OR away_entry_id IS NOT NULL)
    );
