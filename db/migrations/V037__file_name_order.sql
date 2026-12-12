-- The order of file names and nicknames in the file list: case-insensitive, numbers by value ("Patch 2" before
-- "patch 10"), as the browser sorted them before the server took over. Not deterministic, so "a" and "A" are equal
-- here; the id decides between them.
CREATE COLLATION file_name_order (provider = icu, locale = 'de-u-kn-true-ks-level1', deterministic = false);
