-- Team tournaments: teams, their members and the invitations into them. Whether a tournament is played by single
-- accounts or teams is its entry kind; one row in tournament_entries stays one occupied place, held by either.
ALTER TABLE tournaments
    DROP CONSTRAINT tournaments_entry_kind_check,
    ADD CONSTRAINT tournaments_entry_kind_check CHECK (entry_kind IN ('solo', 'team')),
    ADD COLUMN team_size smallint CHECK (team_size BETWEEN 2 AND 10),
    ADD COLUMN substitutes smallint CHECK (substitutes BETWEEN 0 AND 3),
    -- Existing tournaments are single ones and have neither.
    ADD CONSTRAINT tournaments_team_settings
        CHECK ((entry_kind = 'team') = (team_size IS NOT NULL) AND (team_size IS NULL) = (substitutes IS NULL));

CREATE TABLE tournament_teams (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tournament_id bigint NOT NULL,
    entry_kind text NOT NULL DEFAULT 'team' CHECK (entry_kind = 'team'),
    name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 30),
    -- Open teams can be joined by anyone, the others only with an invitation.
    open boolean NOT NULL DEFAULT false,
    captain_id bigint NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- The kind of a tournament cannot change while it has a team.
    FOREIGN KEY (tournament_id, entry_kind) REFERENCES tournaments (id, entry_kind) ON DELETE CASCADE,
    -- Target of the composite foreign keys, so nothing points at a team of another tournament.
    UNIQUE (id, tournament_id)
);

CREATE UNIQUE INDEX tournament_teams_name_idx ON tournament_teams (tournament_id, lower(name));

CREATE TABLE tournament_team_members (
    team_id bigint NOT NULL,
    tournament_id bigint NOT NULL,
    -- Accounts are disabled, never deleted, so members stay referenced.
    account_id bigint NOT NULL REFERENCES accounts(id),
    joined_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (team_id, account_id),
    FOREIGN KEY (team_id, tournament_id) REFERENCES tournament_teams (id, tournament_id) ON DELETE CASCADE,
    -- An account is in at most one team of a tournament.
    UNIQUE (tournament_id, account_id)
);

-- The captain is a member. Checked at the commit, because a new team and its first member are stored one after another.
ALTER TABLE tournament_teams
    ADD CONSTRAINT tournament_teams_captain_is_member FOREIGN KEY (id, captain_id)
        REFERENCES tournament_team_members (team_id, account_id) DEFERRABLE INITIALLY DEFERRED;

-- An open invitation. It disappears when it is accepted, declined or withdrawn or its team goes; after the
-- registration deadline or a cancellation it no longer counts. read_at is the read state of its one recipient.
CREATE TABLE tournament_team_invitations (
    team_id bigint NOT NULL,
    tournament_id bigint NOT NULL,
    account_id bigint NOT NULL REFERENCES accounts(id),
    invited_by bigint NOT NULL REFERENCES accounts(id),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    read_at timestamptz,
    PRIMARY KEY (team_id, account_id),
    FOREIGN KEY (team_id, tournament_id) REFERENCES tournament_teams (id, tournament_id) ON DELETE CASCADE
);

-- The bell reads the invitations of one account.
CREATE INDEX tournament_team_invitations_account_idx ON tournament_team_invitations (account_id);

-- A team holds a place only while it has enough players.
ALTER TABLE tournament_entries
    ADD COLUMN team_id bigint,
    ADD CONSTRAINT tournament_entries_team FOREIGN KEY (team_id, tournament_id)
        REFERENCES tournament_teams (id, tournament_id) ON DELETE CASCADE,
    ADD CONSTRAINT tournament_entries_one_per_team UNIQUE (team_id),
    DROP CONSTRAINT tournament_entries_holder,
    ADD CONSTRAINT tournament_entries_holder
        CHECK ((entry_kind = 'solo') = (account_id IS NOT NULL) AND (entry_kind = 'team') = (team_id IS NOT NULL));
