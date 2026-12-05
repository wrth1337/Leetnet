-- Where the account sits, as free text such as "B12". Optional, and deliberately not unique, so that two people
-- can swap seats without a step in between. Existing accounts start without a seat.
ALTER TABLE accounts ADD COLUMN seat text
    CHECK (seat = btrim(seat) AND char_length(seat) BETWEEN 1 AND 20);
