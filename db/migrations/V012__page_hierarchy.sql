-- A page may be the subpage of one other page. There is exactly one level, and the menu order becomes editable.

-- Sibling order: menu entries are ordered among themselves, subpages within their parent.
-- Existing menu entries keep their order (until now the time they were added).
CREATE SEQUENCE page_positions AS bigint;
ALTER TABLE pages ADD COLUMN position bigint;
UPDATE pages p SET position = numbered.position
FROM (SELECT id, row_number() OVER (ORDER BY navigation_added_at NULLS LAST, id) AS position FROM pages) numbered
WHERE p.id = numbered.id;
SELECT setval('page_positions', COALESCE((SELECT max(position) FROM pages), 1), (SELECT count(*) > 0 FROM pages));
ALTER TABLE pages
    ALTER COLUMN position SET DEFAULT nextval('page_positions'),
    ALTER COLUMN position SET NOT NULL;
-- From here on navigation_added_at only marks a menu entry; position decides the order.

-- The one-level rule is a foreign key, so it also holds for concurrent changes: the referenced key includes
-- is_subpage, and the referencing side is constantly false. A subpage cannot be chosen as parent, and a page
-- with subpages cannot get a parent. Deleting a parent leaves its subpages as pages of their own.
ALTER TABLE pages
    ADD COLUMN parent_id bigint,
    ADD COLUMN is_subpage boolean GENERATED ALWAYS AS (parent_id IS NOT NULL) STORED,
    ADD COLUMN parent_is_subpage boolean NOT NULL DEFAULT false CHECK (NOT parent_is_subpage);

ALTER TABLE pages
    ADD CONSTRAINT pages_id_level_key UNIQUE (id, is_subpage),
    ADD CONSTRAINT pages_parent_fkey FOREIGN KEY (parent_id, parent_is_subpage)
        REFERENCES pages (id, is_subpage) ON DELETE SET NULL (parent_id),
    ADD CONSTRAINT pages_not_own_parent CHECK (parent_id <> id),
    -- Subpages appear in the menu below their parent and never as an entry of their own.
    ADD CONSTRAINT pages_subpage_without_menu_entry CHECK (parent_id IS NULL OR navigation_added_at IS NULL);

CREATE INDEX pages_parent_idx ON pages (parent_id, position) WHERE parent_id IS NOT NULL;
