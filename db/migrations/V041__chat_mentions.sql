-- Accounts mentioned in a room message (v0.10). The server stores a mention only after it checked that the text
-- names the account and that the account may read the room, so every row is a valid one at the time of sending.
-- A message mentions an account once, however often the text names it. `written_as` is the nickname as it stood in
-- the text: the view looks for that text and shows the account's current nickname in its place.
-- The rows go with their message and with the mentioned account (being mentioned is no content of its own, so it does
-- not keep the account from being deleted) (a room that is deleted takes its messages along). Moderation removes the text of
-- a message and its rows in the same statement. Mentions exist only in rooms, direct conversations have none.
CREATE TABLE chat_message_mentions (
    message_id bigint NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
    account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    written_as text NOT NULL,
    PRIMARY KEY (message_id, account_id),
    CONSTRAINT chat_message_mentions_written_as_length CHECK (length(written_as) BETWEEN 1 AND 64)
);
