-- Images of pages (v0.11). An image belongs to one page and follows its rights. Without a page it was uploaded while
-- writing a new one: only its uploader reads it until creating the page attaches it. The content lives in the file
-- storage under the random storage key, like a file; the row never changes its content, so browsers keep it for good.
-- Deleting a page removes the rows (the application removes the contents after the commit). An account that uploaded
-- an image can only be deactivated.
CREATE TABLE page_images (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    page_id bigint REFERENCES pages(id) ON DELETE CASCADE,
    uploader_id bigint NOT NULL REFERENCES accounts(id),
    name text NOT NULL,
    storage_key uuid NOT NULL,
    mime_type text NOT NULL,
    -- After metadata was removed.
    size_bytes integer NOT NULL,
    -- As the image is shown, after its orientation.
    width integer NOT NULL,
    height integer NOT NULL,
    uploaded_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT page_images_name_format CHECK (length(btrim(name)) BETWEEN 1 AND 255 AND name !~ '[[:cntrl:]/\\]'),
    CONSTRAINT page_images_mime_type CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/gif', 'image/webp')),
    CONSTRAINT page_images_size CHECK (size_bytes BETWEEN 1 AND 10485760),
    CONSTRAINT page_images_dimensions CHECK (width > 0 AND height > 0),
    CONSTRAINT page_images_storage_key_key UNIQUE (storage_key)
);

-- The images of one page, and attaching or removing them.
CREATE INDEX page_images_page_idx ON page_images (page_id);
-- Deleting an account looks up its images.
CREATE INDEX page_images_uploader_idx ON page_images (uploader_id);
