-- Reactions to chat messages (v0.10): one of six fixed emojis, once per account and message. Tapping a reaction
-- again takes it back, so a row exists exactly while the reaction does. The rows go with their message and with the
-- reacting account (a reaction is no content of its own, so it does not keep the account from being deleted).
-- Moderation deletes the rows of a message together with its text. Rooms and direct conversations both have reactions.
-- The emojis are spelled out as escapes: 👍 ❤️ 😂 😮 😢 🎉
CREATE TABLE chat_message_reactions (
    message_id bigint NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
    account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    emoji text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (message_id, account_id, emoji),
    CONSTRAINT chat_message_reactions_emoji CHECK (emoji IN (
        E'\U0001F44D', E'❤️', E'\U0001F602', E'\U0001F62E', E'\U0001F622', E'\U0001F389'))
);
