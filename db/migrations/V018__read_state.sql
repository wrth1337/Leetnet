-- Read state per account: how far each chat was read, which announcements were read, and from when on anything
-- counts as new at all. Notifications and unread counters are derived from these and the content when queried,
-- so withdrawals, moderation and permission changes take effect without stored notifications to clean up.

-- Everything created up to this point counts as read for the account. Existing accounts get the time of this
-- upgrade, so it starts without a backlog; new accounts get the time they are created.
ALTER TABLE accounts ADD COLUMN read_baseline_at timestamptz;
UPDATE accounts SET read_baseline_at = CURRENT_TIMESTAMP;
ALTER TABLE accounts ALTER COLUMN read_baseline_at SET NOT NULL;
ALTER TABLE accounts ALTER COLUMN read_baseline_at SET DEFAULT CURRENT_TIMESTAMP;

-- How far one account has read one room or direct conversation: the sort key (created_at, id) of the last read
-- message, the order history and chat list use. A message is unread while its key is greater. The key is a position,
-- not a reference, so it has no foreign key to chat_messages; it is always copied from a message of this chat.
-- created_at and id do not follow commit order: a message committed after a later one was already read counts as
-- read. That window is as short as the sending transaction, and the message shows above the one that was read.
-- The read state goes with its account or room.
CREATE TABLE chat_read_states (
    account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    room_id bigint REFERENCES chat_rooms(id) ON DELETE CASCADE,
    conversation_id bigint REFERENCES direct_conversations(id),
    last_read_created_at timestamptz NOT NULL,
    last_read_message_id bigint NOT NULL,
    CONSTRAINT chat_read_states_one_chat CHECK (num_nonnulls(room_id, conversation_id) = 1),
    CONSTRAINT chat_read_states_room_key UNIQUE (account_id, room_id),
    CONSTRAINT chat_read_states_conversation_key UNIQUE (account_id, conversation_id)
);

-- Deleting a room looks up its read states; the unique keys start with account_id and do not serve that lookup.
CREATE INDEX chat_read_states_room_id_idx ON chat_read_states (room_id);
CREATE INDEX chat_read_states_conversation_id_idx ON chat_read_states (conversation_id);

-- An announcement one account has read. Withdrawing and publishing it again keep the row, so it stays read.
CREATE TABLE announcement_reads (
    account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    announcement_id bigint NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
    read_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (account_id, announcement_id)
);

-- Deleting an announcement looks up its read marks.
CREATE INDEX announcement_reads_announcement_id_idx ON announcement_reads (announcement_id);
