DO $$
DECLARE
    benjamin_id bigint;
    other_account_id bigint;
    participants_id bigint;
    editors_id bigint;
BEGIN
    INSERT INTO groups (name) VALUES ('Teilnehmer') RETURNING id INTO participants_id;
    INSERT INTO groups (name) VALUES ('Redaktion') RETURNING id INTO editors_id;
    INSERT INTO actions (key) VALUES ('posts.publish'), ('announcements.publish');

    INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('BWirth', 'Benjamin', 'Wirth', 'test-hash-1') RETURNING id INTO benjamin_id;
    INSERT INTO group_memberships (account_id, group_id) VALUES (benjamin_id, participants_id);

    INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('BWirth2', 'Benjamin', 'Wirth', 'test-hash-2') RETURNING id INTO other_account_id;
    INSERT INTO group_memberships (account_id, group_id)
    VALUES (other_account_id, participants_id), (benjamin_id, editors_id);
    INSERT INTO group_grants (group_id, action_key)
    VALUES (participants_id, 'posts.publish'), (editors_id, 'posts.publish'), (editors_id, 'announcements.publish');

    IF (SELECT id FROM accounts WHERE nickname = 'bwirth') IS DISTINCT FROM benjamin_id THEN
        RAISE EXCEPTION 'Nickname lookup must be case-insensitive.';
    END IF;

    BEGIN
        INSERT INTO accounts (nickname, first_name, last_name, password_hash)
        VALUES ('bWIRTH', 'Bea', 'Wirth', 'test-hash-3');
        RAISE EXCEPTION 'A duplicate nickname was accepted.';
    EXCEPTION WHEN unique_violation THEN
        NULL;
    END;

    BEGIN
        INSERT INTO group_memberships (account_id, group_id) VALUES (benjamin_id, participants_id);
        RAISE EXCEPTION 'A duplicate membership was accepted.';
    EXCEPTION WHEN unique_violation THEN
        NULL;
    END;

    BEGIN
        INSERT INTO group_grants (group_id, action_key) VALUES (editors_id, 'posts.publish');
        RAISE EXCEPTION 'A duplicate group grant was accepted.';
    EXCEPTION WHEN unique_violation THEN
        NULL;
    END;

    BEGIN
        INSERT INTO group_memberships (account_id, group_id) VALUES (-1, participants_id);
        RAISE EXCEPTION 'A membership with a missing account was accepted.';
    EXCEPTION WHEN foreign_key_violation THEN
        NULL;
    END;

    BEGIN
        -- The failed membership insert must also roll back account creation.
        INSERT INTO accounts (nickname, first_name, last_name, password_hash)
        VALUES ('LWirth', 'Lena', 'Wirth', 'test-hash-4');
        INSERT INTO group_memberships (account_id, group_id)
        SELECT id, -1 FROM accounts WHERE nickname = 'LWirth';
        RAISE EXCEPTION 'A membership with a missing group was accepted.';
    EXCEPTION WHEN foreign_key_violation THEN
        NULL;
    END;
    IF EXISTS (SELECT 1 FROM accounts WHERE nickname = 'LWirth') THEN
        RAISE EXCEPTION 'Account creation left an account behind after rollback.';
    END IF;

    BEGIN
        INSERT INTO group_grants (group_id, action_key) VALUES (-1, 'posts.publish');
        RAISE EXCEPTION 'A grant with a missing group was accepted.';
    EXCEPTION WHEN foreign_key_violation THEN
        NULL;
    END;

    BEGIN
        INSERT INTO group_grants (group_id, action_key) VALUES (editors_id, 'posts.unknown');
        RAISE EXCEPTION 'A grant with a missing action was accepted.';
    EXCEPTION WHEN foreign_key_violation THEN
        NULL;
    END;

    BEGIN
        UPDATE accounts SET nickname = 'bwirth2' WHERE id = benjamin_id;
        RAISE EXCEPTION 'Renaming the account to a duplicate nickname succeeded.';
    EXCEPTION WHEN unique_violation THEN
        NULL;
    END;
    IF (SELECT id FROM accounts WHERE nickname = 'bwirth') IS DISTINCT FROM benjamin_id THEN
        RAISE EXCEPTION 'The failed rename changed the existing nickname.';
    END IF;

    UPDATE accounts SET nickname = 'Bénny' WHERE id = benjamin_id;
    IF (SELECT id FROM accounts WHERE nickname = 'BÉNNY') IS DISTINCT FROM benjamin_id
        OR EXISTS (SELECT 1 FROM accounts WHERE nickname IN ('BWirth', 'Benny')) THEN
        RAISE EXCEPTION 'Only the new accented nickname should resolve to the same account.';
    END IF;
    IF (SELECT array_agg(group_id ORDER BY group_id) FROM group_memberships WHERE account_id = benjamin_id)
        IS DISTINCT FROM ARRAY[participants_id, editors_id] THEN
        RAISE EXCEPTION 'The rename changed the group memberships.';
    END IF;
    IF (SELECT count(*) FROM group_memberships AS m JOIN group_grants AS g USING (group_id)
        WHERE m.account_id = benjamin_id AND g.action_key = 'posts.publish') <> 2 THEN
        RAISE EXCEPTION 'Both groups must grant publishing access after the rename.';
    END IF;

    DELETE FROM group_grants WHERE group_id = participants_id AND action_key = 'posts.publish';
    IF (SELECT count(*) FROM group_memberships AS m JOIN group_grants AS g USING (group_id)
        WHERE m.account_id = benjamin_id AND g.action_key = 'posts.publish') <> 1 THEN
        RAISE EXCEPTION 'The other group must still grant publishing access after revocation.';
    END IF;

    DELETE FROM group_grants WHERE group_id = editors_id AND action_key = 'posts.publish';
    IF (SELECT array_agg(g.action_key) FROM group_memberships AS m JOIN group_grants AS g USING (group_id)
        WHERE m.account_id = benjamin_id) IS DISTINCT FROM ARRAY['announcements.publish'] THEN
        RAISE EXCEPTION 'Only the announcement grant should remain after both revocations.';
    END IF;

    UPDATE accounts SET status = 'disabled' WHERE id = benjamin_id;
    IF (SELECT count(*) FROM accounts AS a JOIN group_memberships AS m ON m.account_id = a.id
        WHERE a.id = benjamin_id AND a.status = 'disabled') <> 2 THEN
        RAISE EXCEPTION 'A disabled account must retain its memberships.';
    END IF;
END;
$$;
