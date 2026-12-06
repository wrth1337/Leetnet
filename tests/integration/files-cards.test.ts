import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setUpFiles } from '../fixtures/files-app';

// "Patches": Olga (Orga) uploads, Tina (Zuschauer) downloads, Nora has no group.
test('Die Kartendaten eines Dateilinks richten sich nach dem aktuellen Recht des Lesers.', async (t) => {
  const { sql, request, cookieOf, as, upload } = await setUpFiles(t);
  const file = await upload(await as('Olga'), 'Übersicht.zip', Buffer.from('inhalt'));
  const cookies = {
    Admin: await cookieOf('Admin', 'Admin-Test-123'), Olga: await cookieOf('Olga'),
    Tina: await cookieOf('Tina'), Nora: await cookieOf('Nora'),
  };
  const cardsOf = async (nickname: keyof typeof cookies, ...ids: string[]) => {
    const response = await request(`/files/cards?${new URLSearchParams(ids.map((id) => ['id', id]))}`,
      { headers: { Cookie: cookies[nickname] } });
    assert.equal(response.status, 200);
    return (await response.json() as { cards: Record<string, unknown> }).cards;
  };
  const available = { state: 'available', name: 'Übersicht.zip', sizeBytes: 6, category: 'Patches' };

  await t.test('Mit Recht gibt es Name, Größe und Kategorie, ohne Recht nur den Hinweis.', async () => {
    for (const nickname of ['Admin', 'Olga', 'Tina'] as const) {
      assert.deepEqual(await cardsOf(nickname, file.id), { [file.id]: available }, nickname);
    }
    assert.deepEqual(await cardsOf('Nora', file.id), { [file.id]: { state: 'forbidden' } });
    assert.deepEqual(await cardsOf('Nora', '999999', 'abc'), { 999999: { state: 'missing' }, abc: { state: 'missing' } });
  });

  await t.test('Eine umbenannte Kategorie steht mit ihrem neuen Namen auf der Karte.', async () => {
    await sql("UPDATE file_categories SET name = 'Updates' WHERE name = 'Patches'");
    assert.deepEqual(await cardsOf('Tina', file.id), { [file.id]: { ...available, category: 'Updates' } });
  });

  await t.test('Nach Rechteentzug und Löschen ändert sich dieselbe Anfrage.', async () => {
    await sql("DELETE FROM file_category_grants WHERE group_id = (SELECT id FROM groups WHERE name = 'Zuschauer')");
    assert.deepEqual(await cardsOf('Tina', file.id), { [file.id]: { state: 'forbidden' } });
    await sql(`DELETE FROM files WHERE id = ${file.id}`);
    assert.deepEqual(await cardsOf('Admin', file.id), { [file.id]: { state: 'missing' } });
  });

  await t.test('Ohne Sitzung und mit zu vielen Ids wird abgewiesen.', async () => {
    assert.equal((await request(`/files/cards?id=${file.id}`)).status, 401);
    const many = new URLSearchParams(Array.from({ length: 101 }, (_, index) => ['id', String(index + 1)]));
    assert.equal((await request(`/files/cards?${many}`, { headers: { Cookie: cookies.Tina } })).status, 400);
  });
});
