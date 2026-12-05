-- The upload a file came from. Asking for an upload or finishing it again after the commit (the answer got lost)
-- then names the file instead of reporting an unknown upload. One upload creates at most one file; files from
-- before this migration have no known upload and keep NULL.
ALTER TABLE files ADD COLUMN upload_id uuid;
ALTER TABLE files ADD CONSTRAINT files_upload_id_key UNIQUE (upload_id);
