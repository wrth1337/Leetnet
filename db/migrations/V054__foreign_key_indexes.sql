-- Indexes for the foreign keys without one: deleting or changing a referenced row, such as an account, would
-- otherwise read the whole referencing table. Several of them also serve queries, such as the sessions of an account.
CREATE INDEX sessions_account_idx ON sessions (account_id);
CREATE INDEX group_memberships_group_idx ON group_memberships (group_id);
CREATE INDEX group_grants_action_idx ON group_grants (action_key);
CREATE INDEX chat_message_mentions_account_idx ON chat_message_mentions (account_id);
CREATE INDEX chat_message_reactions_account_idx ON chat_message_reactions (account_id);
CREATE INDEX schedule_items_author_idx ON schedule_items (author_id);

CREATE INDEX tournaments_created_by_idx ON tournaments (created_by);
CREATE INDEX tournament_entries_account_idx ON tournament_entries (account_id);
CREATE INDEX tournament_entries_withdrawn_by_idx ON tournament_entries (withdrawn_by);
CREATE INDEX tournament_team_members_account_idx ON tournament_team_members (account_id);
CREATE INDEX tournament_team_invitations_invited_by_idx ON tournament_team_invitations (invited_by);
CREATE INDEX tournament_matches_tournament_idx ON tournament_matches (tournament_id);
CREATE INDEX tournament_matches_home_entry_idx ON tournament_matches (home_entry_id);
CREATE INDEX tournament_matches_away_entry_idx ON tournament_matches (away_entry_id);
CREATE INDEX tournament_matches_decided_by_idx ON tournament_matches (decided_by);
CREATE INDEX tournament_match_reports_reported_by_idx ON tournament_match_reports (reported_by);
CREATE INDEX tournament_match_reports_disputed_by_idx ON tournament_match_reports (disputed_by);
CREATE INDEX tournament_match_reports_read_by_idx ON tournament_match_reports (read_by);
CREATE INDEX tournament_attempts_reported_by_idx ON tournament_attempts (reported_by);
CREATE INDEX tournament_attempts_decided_by_idx ON tournament_attempts (decided_by);

-- The installation is a single row; its indexes cost nothing and keep the rule free of exceptions.
CREATE INDEX installation_initial_admin_idx ON installation (initial_admin_id);
CREATE INDEX installation_admin_group_idx ON installation (admin_group_id);
CREATE INDEX installation_participant_group_idx ON installation (participant_group_id);
CREATE INDEX installation_screen_edited_by_idx ON installation (screen_edited_by);
