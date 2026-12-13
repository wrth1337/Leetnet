import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyRemovals, groupMessages, isClientMessageId, isMessageTooLong, mergeMessages, normalizeMessage, restartHistory, stillPending,
  newestPageSize, type ChatMessage,
} from '../../src/domain/chat-messages';
import { formatDayHeading } from '../../src/domain/time-format';

function message(id: string, createdAt = '2026-12-03T10:00:00.000000Z', senderId = '1'): ChatMessage {
  return {
    id, createdAt, clientMessageId: `client-${id}`, body: `Nachricht ${id}`,
    sender: { id: senderId, nickname: 'Anna', initials: 'AA', isAdmin: false },
  };
}
const ids = (messages: ChatMessage[]) => messages.map((entry) => entry.id);

test('Nachrichtentext wird getrimmt und muss 1 bis 2000 Zeichen haben.', () => {
  assert.equal(normalizeMessage('  Hallo\r\nWelt \n'), 'Hallo\nWelt');
  assert.equal(normalizeMessage('a'), 'a');
  assert.equal(normalizeMessage('a'.repeat(2000))?.length, 2000);
  // An emoji counts once, as in PostgreSQL.
  assert.equal(normalizeMessage('🎮'.repeat(2000)), '🎮'.repeat(2000));
  for (const invalid of ['', '   \n\t ', 'a'.repeat(2001), '🎮'.repeat(2001), 'a\0b', 42, null, undefined]) {
    assert.equal(normalizeMessage(invalid), null, JSON.stringify(invalid));
  }
});

test('Die Sende-ID ist eine UUID der Version 4.', () => {
  assert.ok(isClientMessageId('3f2b8c1e-9a4d-4c7b-8e21-0a1b2c3d4e5f'));
  for (const invalid of ['', '1', '3f2b8c1e-9a4d-1c7b-8e21-0a1b2c3d4e5f', '3F2B8C1E-9A4D-4C7B-8E21-0A1B2C3D4E5F', null]) {
    assert.equal(isClientMessageId(invalid), false, String(invalid));
  }
});

test('Verlauf und Live-Nachrichten werden nach Zeit und ID geordnet und je ID nur einmal gezeigt.', () => {
  const early = '2026-12-03T09:00:00.000001Z';
  const history = mergeMessages([], [message('10'), message('9'), message('11')]);
  assert.deepEqual(ids(history), ['9', '10', '11']);
  // Overlapping page and a message older than the ones already shown.
  const merged = mergeMessages(history, [message('11'), message('12', early), message('9')]);
  assert.deepEqual(ids(merged), ['12', '9', '10', '11']);
  // Microseconds decide before the ID does.
  const close = mergeMessages([message('2', '2026-12-03T10:00:00.000002Z')], [message('3', '2026-12-03T10:00:00.000001Z')]);
  assert.deepEqual(ids(close), ['3', '2']);
});

test('Eine bestätigte eigene Nachricht ist nicht mehr ausstehend.', () => {
  const pending = [{ clientMessageId: 'client-1' }, { clientMessageId: 'client-2' }];
  assert.deepEqual(stillPending(pending, [message('1')], '1'), [{ clientMessageId: 'client-2' }]);
  // Another sender's message with the same send id does not confirm ours.
  assert.deepEqual(stillPending(pending, [message('1')], '2'), pending);
});

test('Gruppen entstehen je Absender und Tag mit höchstens fünf Minuten Abstand.', () => {
  const groups = groupMessages([
    message('1', '2026-12-02T22:58:00.000000Z'),
    message('2', '2026-12-02T23:01:00.000000Z'), // 00:01 in Berlin: a new day
    message('3', '2026-12-02T23:06:00.000000Z'),
    message('4', '2026-12-02T23:11:01.000000Z'),
    message('5', '2026-12-02T23:11:30.000000Z', '2'),
  ]);
  assert.deepEqual(groups.map((entry) => [entry.day, entry.startsGroup]), [
    ['2026-12-02', true], ['2026-12-03', true], [null, false], [null, true], [null, true],
  ]);
});

test('Datumstrenner heißen Heute, Gestern oder nennen das volle Datum.', () => {
  const now = new Date('2026-12-03T08:00:00Z');
  assert.equal(formatDayHeading('de', new Date('2026-12-02T23:30:00Z'), now), 'Heute');
  assert.equal(formatDayHeading('de', new Date('2026-12-02T12:00:00Z'), now), 'Gestern');
  assert.equal(formatDayHeading('de', new Date('2026-12-01T12:00:00Z'), now), 'Dienstag, 1. Dezember 2026');
});

test('Eine Löschung gilt auch für eine Kopie, die erst danach eintrifft.', () => {
  const removed = new Set(['1']);
  const merged = mergeMessages(applyRemovals([message('1')], removed), [message('1'), message('2')]);
  assert.deepEqual(applyRemovals(merged, removed).map((entry) => entry.body), [null, 'Nachricht 2']);
});

test('Nach einem Verbindungsabbruch ersetzt der Abgleich gelöschte Inhalte und ergänzt verpasste Nachrichten je einmal.', () => {
  // A live message arrived after reconnecting, before the answer of the sync request.
  const shown = mergeMessages([message('5'), message('6'), message('7')], [message('9')]);
  const reconciled = mergeMessages(shown, [message('5'), { ...message('6'), body: null }, message('7'), message('8'), message('9')]);
  assert.deepEqual(ids(reconciled), ['5', '6', '7', '8', '9']);
  assert.deepEqual(reconciled.map((entry) => entry.body), ['Nachricht 5', null, 'Nachricht 7', 'Nachricht 8', 'Nachricht 9']);
});

test('Fehlt zu viel, beginnt der Verlauf mit der jüngsten Seite neu; spätere Live-Nachrichten bleiben.', () => {
  const shown = [message('1'), message('2'), message('300')];
  assert.deepEqual(ids(restartHistory(shown, [message('298'), message('299')])), ['298', '299', '300']);
  assert.deepEqual(ids(restartHistory(shown, [])), ['1', '2', '300']);
});

test('Zu langer Text wird von sonst ungültigem unterschieden.', () => {
  assert.equal(isMessageTooLong('a'.repeat(2001)), true);
  assert.equal(isMessageTooLong(`  ${'a'.repeat(2000)}  `), false);
  assert.equal(isMessageTooLong('   '), false);
  assert.equal(isMessageTooLong(42), false);
});

for (const [fromHere, size] of [[1, 20], [15, 20], [16, 21], [60, 65], [199, 200]] as const) {
  test(`newestPageSize: ${fromHere} Nachrichten ab der ersten ungelesenen ergeben eine Seite von ${size}.`, () =>
    assert.equal(newestPageSize(fromHere), size));
}
