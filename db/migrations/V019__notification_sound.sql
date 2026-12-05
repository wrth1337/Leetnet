-- Whether the account hears a sound for new notifications, on all its devices. On for new accounts and for
-- those that exist at this upgrade.
ALTER TABLE accounts ADD COLUMN notification_sound boolean NOT NULL DEFAULT true;
