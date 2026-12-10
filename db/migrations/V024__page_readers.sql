-- The groups a page is restricted to. A page without a row is readable by every signed-in account, so existing pages
-- stay open. Deleting a group removes its rows; a page that loses its last row is open to everyone again.
CREATE TABLE page_readers (
    page_id bigint NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
    group_id bigint NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    PRIMARY KEY (page_id, group_id)
);

CREATE INDEX page_readers_group_idx ON page_readers (group_id);
