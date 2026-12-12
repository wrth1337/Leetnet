-- The application is called Leetnet. New installations get that as the default LAN name; a stored name stays.
ALTER TABLE installation ALTER COLUMN party_name SET DEFAULT 'Leetnet';
