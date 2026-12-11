-- The language an account has chosen for the interface. NULL: no choice of its own, the cookie and the browser decide.
ALTER TABLE accounts ADD COLUMN language text CHECK (language IN ('de', 'en'));
