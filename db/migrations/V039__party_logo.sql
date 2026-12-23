-- The logo of the LAN party: one image per installation, stored with the other settings. Without one the
-- sidebar shows the first letter of the name. The version changes with every upload and removal and goes into
-- the address of the image, so browsers can keep it for good.
ALTER TABLE installation
  ADD COLUMN logo bytea,
  ADD COLUMN logo_type text,
  ADD COLUMN logo_version integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT installation_logo_complete CHECK ((logo IS NULL) = (logo_type IS NULL)),
  ADD CONSTRAINT installation_logo_type CHECK (logo_type IN ('image/png', 'image/jpeg', 'image/webp')),
  ADD CONSTRAINT installation_logo_size CHECK (octet_length(logo) <= 1048576);
