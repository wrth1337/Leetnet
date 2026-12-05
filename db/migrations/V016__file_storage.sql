-- File storage: categories in admin order, category grants per group, complete files (the catalog) and
-- incomplete upload sessions. A file row exists only once content and metadata are complete; an upload session
-- lives in its own table and is therefore never a catalog entry. Finishing an upload deletes the session and
-- inserts the file in one transaction.

-- New categories are appended behind all others; reordering swaps positions.
CREATE SEQUENCE file_category_positions AS bigint;

CREATE TABLE file_categories (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
    position bigint NOT NULL DEFAULT nextval('file_category_positions'),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER SEQUENCE file_category_positions OWNED BY file_categories.position;

-- Category names are compared case-insensitively, like group and room names.
CREATE UNIQUE INDEX file_categories_name_unique ON file_categories (lower(name));

-- A grant gives one group one level in one category: 'download', or 'upload', which includes download.
-- No row means no access; admins have every right without a grant. Grants go with their category or group.
CREATE TABLE file_category_grants (
    category_id bigint NOT NULL REFERENCES file_categories(id) ON DELETE CASCADE,
    group_id bigint NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    access text NOT NULL CHECK (access IN ('download', 'upload')),
    PRIMARY KEY (category_id, group_id)
);

-- Categories visible through the groups of one account.
CREATE INDEX file_category_grants_group_idx ON file_category_grants (group_id);

-- Display names are shown and sent in Content-Disposition but never used as a path; the content lives under the
-- random storage key. Several files may share a display name. A category with files cannot be deleted, and an
-- account that uploaded a file can only be deactivated.
CREATE TABLE files (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    category_id bigint NOT NULL REFERENCES file_categories(id),
    name text NOT NULL,
    storage_key uuid NOT NULL,
    -- bigint holds sizes far beyond the 20 GB per file the product plan requires.
    size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
    mime_type text NOT NULL,
    sha256 bytea NOT NULL CHECK (octet_length(sha256) = 32),
    uploader_id bigint NOT NULL REFERENCES accounts(id),
    uploaded_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT files_name_format CHECK (length(btrim(name)) BETWEEN 1 AND 255 AND name !~ '[[:cntrl:]/\\]'),
    -- type/subtype in lower case without parameters, as the application normalizes it.
    CONSTRAINT files_mime_type_format CHECK (
        length(mime_type) <= 255 AND mime_type ~ '^[a-z0-9][a-z0-9!#$&^_.+-]*/[a-z0-9][a-z0-9!#$&^_.+-]*$'
    ),
    CONSTRAINT files_storage_key_key UNIQUE (storage_key)
);

-- Files of one category, newest first (the default order), and the file count per category.
CREATE INDEX files_category_idx ON files (category_id, uploaded_at DESC, id);
-- Deleting an account looks up its files.
CREATE INDEX files_uploader_idx ON files (uploader_id);

-- An upload in progress: the partial content lives under its storage key, which the finished file takes over.
-- The random id addresses the upload. Deleting the category or the account drops the session; the partial
-- content without a referencing row is freed by the cleanup of orphaned storage keys.
CREATE TABLE upload_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    category_id bigint NOT NULL REFERENCES file_categories(id) ON DELETE CASCADE,
    file_name text NOT NULL,
    mime_type text NOT NULL,
    storage_key uuid NOT NULL,
    -- Last modification of the chosen file as the browser reports it (File.lastModified, milliseconds). Together
    -- with name and size it decides whether a file chosen again after a reload continues this upload.
    source_last_modified timestamptz NOT NULL,
    declared_size bigint NOT NULL CHECK (declared_size >= 0),
    received_bytes bigint NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_activity_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT upload_sessions_file_name_format CHECK (
        length(btrim(file_name)) BETWEEN 1 AND 255 AND file_name !~ '[[:cntrl:]/\\]'
    ),
    CONSTRAINT upload_sessions_mime_type_format CHECK (
        length(mime_type) <= 255 AND mime_type ~ '^[a-z0-9][a-z0-9!#$&^_.+-]*/[a-z0-9][a-z0-9!#$&^_.+-]*$'
    ),
    CONSTRAINT upload_sessions_received_bytes CHECK (received_bytes BETWEEN 0 AND declared_size),
    CONSTRAINT upload_sessions_storage_key_key UNIQUE (storage_key)
);

-- Open uploads of one account, and the uploads into one category when it is deleted or a grant is revoked.
CREATE INDEX upload_sessions_account_idx ON upload_sessions (account_id);
CREATE INDEX upload_sessions_category_idx ON upload_sessions (category_id);
