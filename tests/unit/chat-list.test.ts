import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyMessage, entryName, filterChats, findEntry, mergeChatList, previewText, setFavoriteEntry, sortChats, unreadEntries,
  type ChatListEntry, type ChatPreview,
} from '../../src/domain/chat-list';
import type { ChatMessage } from '../../src/domain/chat-messages';
import { formatChatListTime } from '../../src/domain/time-format';

const at = (minute: number) => `2026-12-02T10:${String(minute).padStart(2, '0')}:00.000000Z`;
const preview = (id: number, minute: number, body: string | null = 'Hallo', senderId = '2'): ChatPreview =>
  ({ id: String(id), senderId, senderNickname: 'Pixel', body, createdAt: at(minute) });
const room = (id: string, name: string, lastMessage: ChatPreview | null = null, created = 0): ChatListEntry =>
  ({ kind: 'room', id, name, isSystem: false, createdAt: at(created), access: 'write', lastMessage, favorite: false });
const direct = (accountId: string, nickname: string, lastMessage: ChatPreview): ChatListEntry => ({
  kind: 'direct', lastMessage, favorite: false,
  partner: { id: accountId, nickname, firstName: 'Paula', lastName: 'Sommer', initials: 'PS', isAdmin: false },
});
const message = (id: number, minute: number, body: string): ChatMessage => ({
  id: String(id), clientMessageId: '', body, createdAt: at(minute), sender: { id: '2', nickname: 'Pixel', initials: 'P', isAdmin: false },
});
const names = (entries: readonly ChatListEntry[]) => entries.map(entryName);

test('Chats stehen nach letzter Aktivität, leere Räume nach Anlegezeit, bei Gleichstand nach Name.', () => {
  const entries = [
    room('1', 'Zelt', null, 5), room('2', 'Alt', preview(1, 1)), direct('7', 'Mia', preview(2, 9)),
    room('3', 'anfang', null, 5),
  ];
  assert.deepEqual(names(sortChats(entries)), ['Mia', 'anfang', 'Zelt', 'Alt']);
});

test('Die Suche trifft Raumname, Nickname und vollen Namen als Teilstring.', () => {
  const entries = [room('1', 'Allgemein'), direct('7', 'Mia', preview(1, 1))];
  assert.deepEqual(names(filterChats(entries, 'GEMEIN')), ['Allgemein']);
  assert.deepEqual(names(filterChats(entries, 'mi')), ['Mia']);
  assert.deepEqual(names(filterChats(entries, 'paula som')), ['Mia']);
  assert.deepEqual(names(filterChats(entries, '  ')), ['Allgemein', 'Mia']);
  assert.deepEqual(filterChats(entries, 'xyz'), []);
});

test('Die Vorschau nennt Absender in Räumen, „Du“ für eigene und den Vermerk für entfernte Nachrichten.', () => {
  assert.equal(previewText('de', room('1', 'A', preview(1, 1, 'Eins\nZwei')), '9'), 'Pixel: Eins Zwei');
  assert.equal(previewText('de', direct('2', 'Pixel', preview(1, 1)), '9'), 'Hallo');
  assert.equal(previewText('de', direct('2', 'Pixel', preview(1, 1, 'Hallo', '9')), '9'), 'Du: Hallo');
  assert.equal(previewText('de', room('1', 'A', preview(1, 1, null, '9')), '9'), 'Nachricht entfernt');
  assert.equal(previewText('de', room('1', 'A'), '9'), 'Noch keine Nachrichten');
});

test('Eine Live-Nachricht schiebt ihren Chat nach oben; ältere ersetzen die Vorschau nicht.', () => {
  const entries = [room('1', 'Oben', preview(5, 5)), direct('7', 'Mia', preview(2, 2)), room('7', 'Raum 7')];
  const moved = applyMessage(entries, { kind: 'direct', accountId: '7' }, message(8, 8, 'Neu'))!;
  assert.deepEqual(names(moved), ['Mia', 'Oben', 'Raum 7']);
  assert.equal(previewText('de', moved[0]!, '9'), 'Neu');
  const late = applyMessage(moved, { kind: 'direct', accountId: '7' }, message(3, 3, 'Zu spät'))!;
  assert.equal(previewText('de', late[0]!, '9'), 'Neu');
  assert.equal(applyMessage(entries, { kind: 'room', id: '99' }, message(8, 8, 'Neu')), null);
});

test('Eine geladene Liste bestimmt die Chats, behält aber eine inzwischen neuere Nachricht.', () => {
  const current = [room('1', 'A', preview(9, 9, 'Live')), room('2', 'Weg', preview(1, 1))];
  const merged = mergeChatList(current, [room('1', 'A', preview(4, 4, 'Alt')), room('3', 'Neu', preview(5, 5))]);
  assert.deepEqual(names(merged), ['A', 'Neu']);
  assert.equal(previewText('de', merged[0]!, '9'), 'Pixel: Live');
});

test('Die Listenzeit zeigt Uhrzeit, „Gestern“ oder das Datum, aus anderen Jahren mit Jahr.', () => {
  const now = new Date('2026-12-03T12:00:00Z');
  assert.equal(formatChatListTime('de', new Date('2026-12-03T13:32:00Z'), now), '14:32');
  assert.equal(formatChatListTime('de', new Date('2026-12-02T08:00:00Z'), now), 'Gestern');
  assert.equal(formatChatListTime('de', new Date('2026-12-01T08:00:00Z'), now), '01.12.');
  assert.equal(formatChatListTime('de', new Date('2025-12-03T08:00:00Z'), now), '03.12.25');
});

test('Ein Favorit gilt für genau diesen Chat und bleibt bei neuen Nachrichten erhalten.', () => {
  // A room and a partner with the same id are different chats.
  const entries = [room('7', 'Zelt', preview(1, 5)), direct('7', 'Mia', preview(2, 1))];
  const marked = setFavoriteEntry(entries, { kind: 'direct', accountId: '7' }, true);
  assert.deepEqual(marked.map((entry) => [entryName(entry), entry.favorite]), [['Zelt', false], ['Mia', true]]);
  const next = applyMessage(marked, { kind: 'direct', accountId: '7' }, message(3, 9, 'Neu'))!;
  assert.deepEqual(next.map((entry) => [entryName(entry), entry.favorite]), [['Mia', true], ['Zelt', false]]);
  assert.equal(findEntry(setFavoriteEntry(next, { kind: 'direct', accountId: '7' }, false), { kind: 'direct', accountId: '7' })?.favorite, false);
  // A loaded list decides, also about a favorite chosen in another window.
  assert.equal(findEntry(mergeChatList(next, entries), { kind: 'direct', accountId: '7' })?.favorite, false);
  assert.equal(findEntry(next, { kind: 'room', id: '8' }), undefined);
});

test('Die Startseite zeigt nur Chats mit Ungelesenem in Listenreihenfolge, höchstens so viele wie verlangt.', () => {
  const entries = sortChats([
    room('1', 'Alt', preview(1, 1)), room('2', 'Gelesen', preview(2, 8)), direct('7', 'Mia', preview(3, 9)),
    room('3', 'Neu', preview(4, 5)),
  ]);
  // The room 7 and the person 1 share their numbers with the chats above, but are other chats.
  const unread = [
    { kind: 'room' as const, id: '1', count: 4 }, { kind: 'room' as const, id: '3', count: 2 },
    { kind: 'direct' as const, accountId: '7', count: 1 }, { kind: 'room' as const, id: '7', count: 9 },
    { kind: 'direct' as const, accountId: '1', count: 9 },
  ];
  const shown = (limit: number) => unreadEntries(entries, unread, limit).map(({ entry, count }) => `${entryName(entry)}=${count}`);
  assert.deepEqual(shown(5), ['Mia=1', 'Neu=2', 'Alt=4']);
  assert.deepEqual(shown(2), ['Mia=1', 'Neu=2']);
  assert.deepEqual(unreadEntries(entries, [], 5), []);
});
