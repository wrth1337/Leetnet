-- Settings of the projector view (/screen): which kinds of slides and whether the bar of totals are hidden, how
-- long a slide stays and the pages shown as slides of their own. Existing installations show everything.
ALTER TABLE installation
  ADD COLUMN screen_hidden_parts text[] NOT NULL DEFAULT '{}',
  ADD COLUMN screen_slide_seconds integer NOT NULL DEFAULT 15,
  ADD CONSTRAINT installation_screen_parts CHECK (screen_hidden_parts <@ ARRAY[
    'programme', 'announcements', 'polls', 'tournaments', 'results', 'figures', 'bar']::text[]),
  ADD CONSTRAINT installation_screen_seconds CHECK (screen_slide_seconds BETWEEN 5 AND 300);

-- A page appears at most once; deleting it takes its slide with it.
CREATE TABLE screen_pages (
    page_id bigint PRIMARY KEY REFERENCES pages (id) ON DELETE CASCADE
);
