-- Polls on announcements (v0.10): at most one per announcement, with two to eight answers (the count is kept by the
-- application, because a CHECK cannot count rows), one or several choosable, and an optional end. Question and answers
-- are fixed once the first vote exists, so the application locks the poll row while it decides that (voting locks it too).
-- Everything goes with the announcement. A vote goes with its answer and with the voting account (a vote is no content
-- of its own, so it does not keep the account from being deleted).
-- The database does not stop the cascade from answer to vote: deleting answers that have votes would silently delete the
-- votes. Only the application replaces answers, and only after counting the votes under the lock.
-- The votes are anonymous: account_id only keeps "one vote per answer and account" and lets a vote be changed. No query
-- hands it out, not even to admins.
CREATE TABLE announcement_polls (
    announcement_id bigint PRIMARY KEY REFERENCES announcements(id) ON DELETE CASCADE,
    question text NOT NULL CONSTRAINT announcement_polls_question CHECK (char_length(question) BETWEEN 1 AND 200),
    multiple_choice boolean NOT NULL DEFAULT false,
    -- Null: no end. "Close" sets it to the moment of closing.
    ends_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE announcement_poll_options (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    announcement_id bigint NOT NULL REFERENCES announcement_polls(announcement_id) ON DELETE CASCADE,
    position smallint NOT NULL CONSTRAINT announcement_poll_options_position CHECK (position BETWEEN 0 AND 7),
    label text NOT NULL CONSTRAINT announcement_poll_options_label CHECK (char_length(label) BETWEEN 1 AND 100),
    UNIQUE (announcement_id, position),
    -- The target of the vote's foreign key: an answer is only voted for in its own poll.
    UNIQUE (announcement_id, id)
);

CREATE TABLE announcement_poll_votes (
    announcement_id bigint NOT NULL,
    option_id bigint NOT NULL,
    account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (announcement_id, account_id, option_id),
    FOREIGN KEY (announcement_id, option_id) REFERENCES announcement_poll_options (announcement_id, id) ON DELETE CASCADE
);

-- Counting the votes of one answer.
CREATE INDEX announcement_poll_votes_option_idx ON announcement_poll_votes (option_id);
-- Deleting an account looks up its votes.
CREATE INDEX announcement_poll_votes_account_idx ON announcement_poll_votes (account_id);
