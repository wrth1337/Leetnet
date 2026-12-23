-- Whether the account may appear as online to others (v0.10). On for new accounts and for those that exist at this
-- upgrade. Presence itself is never stored: it lives in the memory of the web process.
ALTER TABLE accounts ADD COLUMN show_online_status boolean NOT NULL DEFAULT true;
