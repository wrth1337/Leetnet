-- The projector view (/screen) needs the global right screen.view. It shows only what everyone may see,
-- so nothing else is stored.
INSERT INTO actions (key) VALUES ('screen.view')
ON CONFLICT (key) DO NOTHING;
