-- Chat: rooms with group grants, direct conversations between two accounts, messages of both, and favorites.
-- Accounts are only deactivated, so senders and conversation partners stay referenceable; an account that wrote
-- a message or takes part in a conversation cannot be deleted.

-- A room is open to the groups it is granted to. The system room "Allgemein" is open to every active account
-- regardless of groups; it can neither be renamed nor deleted and has no grants.
CREATE TABLE chat_rooms (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
    is_system boolean NOT NULL DEFAULT false,
    -- Counts as the last activity of a room without messages.
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chat_rooms_id_system_key UNIQUE (id, is_system)
);

-- Room names are compared case-insensitively, like group names.
CREATE UNIQUE INDEX chat_rooms_name_unique ON chat_rooms (lower(name));
CREATE UNIQUE INDEX chat_rooms_one_system_room ON chat_rooms (is_system) WHERE is_system;

-- Only name and system flag are guarded, so a later column can still be filled for every room.
CREATE FUNCTION chat_rooms_protect_system_room() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.is_system THEN
            RAISE EXCEPTION 'The system room cannot be deleted.' USING ERRCODE = 'check_violation';
        END IF;
        RETURN OLD;
    END IF;
    IF NEW.is_system IS DISTINCT FROM OLD.is_system THEN
        RAISE EXCEPTION 'No room can become or stop being the system room.' USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.is_system AND NEW.name IS DISTINCT FROM OLD.name THEN
        RAISE EXCEPTION 'The system room cannot be renamed.' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER chat_rooms_protect_system_room BEFORE UPDATE OF name, is_system OR DELETE ON chat_rooms
    FOR EACH ROW EXECUTE FUNCTION chat_rooms_protect_system_room();

INSERT INTO chat_rooms (name, is_system) VALUES ('Allgemein', true);

-- A grant gives one group read or write access to one room; write includes read, no row means no access.
-- The referenced key includes is_system and the referencing side is constantly false, so the system room
-- cannot get grants (same pattern as the page hierarchy). Grants go with their room or group.
CREATE TABLE chat_room_grants (
    room_id bigint NOT NULL,
    room_is_system boolean NOT NULL DEFAULT false CHECK (NOT room_is_system),
    group_id bigint NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    access text NOT NULL CHECK (access IN ('read', 'write')),
    PRIMARY KEY (room_id, group_id),
    FOREIGN KEY (room_id, room_is_system) REFERENCES chat_rooms (id, is_system) ON DELETE CASCADE
);

-- Rooms readable through the groups of one account.
CREATE INDEX chat_room_grants_group_idx ON chat_room_grants (group_id);

-- A direct conversation connects exactly two different accounts. The pair is stored ordered, so each pair has at
-- most one conversation, no matter who starts it: writers insert LEAST/GREATEST of both ids.
CREATE TABLE direct_conversations (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    first_account_id bigint NOT NULL REFERENCES accounts(id),
    second_account_id bigint NOT NULL REFERENCES accounts(id),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT direct_conversations_ordered_pair CHECK (first_account_id < second_account_id),
    CONSTRAINT direct_conversations_pair_key UNIQUE (first_account_id, second_account_id)
);

CREATE INDEX direct_conversations_second_account_idx ON direct_conversations (second_account_id);

-- Messages of rooms and direct conversations share one table, so a client message id is unique per sender
-- across all chats and the last activity of every chat is read the same way.
CREATE TABLE chat_messages (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sender_id bigint NOT NULL REFERENCES accounts(id),
    room_id bigint REFERENCES chat_rooms(id) ON DELETE CASCADE,
    conversation_id bigint REFERENCES direct_conversations(id),
    -- Chosen by the client for each send attempt; a repeated send with the same id is stored only once.
    -- Browsers offer crypto.randomUUID() only in secure contexts, which a LAN served over http is not,
    -- so the client builds a version 4 UUID from crypto.getRandomValues().
    client_message_id uuid NOT NULL,
    -- NULL once the message was removed by moderation; the row stays for history sync.
    body text,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    removed_at timestamptz,
    CONSTRAINT chat_messages_one_chat CHECK (num_nonnulls(room_id, conversation_id) = 1),
    CONSTRAINT chat_messages_body_length CHECK (body IS NULL OR length(btrim(body)) BETWEEN 1 AND 2000),
    CONSTRAINT chat_messages_removal_clears_body CHECK ((removed_at IS NULL) = (body IS NOT NULL)),
    -- Moderation exists only in rooms; nobody moderates a direct conversation.
    CONSTRAINT chat_messages_removal_in_rooms CHECK (removed_at IS NULL OR room_id IS NOT NULL),
    CONSTRAINT chat_messages_client_message_key UNIQUE (sender_id, client_message_id)
);

-- Newest messages of one chat, older pages before the oldest visible message (ties broken by id),
-- and the last activity of each chat (ORDER BY created_at DESC, id DESC LIMIT 1).
-- created_at is the transaction start and id is drawn at insert, so neither follows commit order: a sync after a
-- reconnect reloads an overlapping window and merges by id instead of asking only for keys after the newest one.
CREATE INDEX chat_messages_room_idx ON chat_messages (room_id, created_at, id) WHERE room_id IS NOT NULL;
CREATE INDEX chat_messages_conversation_idx ON chat_messages (conversation_id, created_at, id)
    WHERE conversation_id IS NOT NULL;

-- A conversation comes into existence only with its first message, in the same transaction. Its messages are
-- never deleted (no moderation in direct conversations, accounts with content are not deleted), so this holds.
CREATE FUNCTION direct_conversations_require_message() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM chat_messages WHERE conversation_id = NEW.id) THEN
        RAISE EXCEPTION 'A direct conversation is created together with its first message.'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER direct_conversations_first_message AFTER INSERT ON direct_conversations
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION direct_conversations_require_message();

-- A favorite belongs to one account and points to exactly one room or conversation; each chat is a favorite
-- of an account at most once (NULLs never collide in the unique keys). It goes with its account or room.
CREATE TABLE chat_favorites (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    room_id bigint REFERENCES chat_rooms(id) ON DELETE CASCADE,
    conversation_id bigint REFERENCES direct_conversations(id),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chat_favorites_one_chat CHECK (num_nonnulls(room_id, conversation_id) = 1),
    CONSTRAINT chat_favorites_room_key UNIQUE (account_id, room_id),
    CONSTRAINT chat_favorites_conversation_key UNIQUE (account_id, conversation_id)
);
