-- Index the foreign keys of chat_favorites. Deleting a room or a direct conversation
-- looks up its favorites; the unique keys start with account_id and do not serve that lookup.
CREATE INDEX chat_favorites_room_id_idx ON chat_favorites (room_id);
CREATE INDEX chat_favorites_conversation_id_idx ON chat_favorites (conversation_id);
