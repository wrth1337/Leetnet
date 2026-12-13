import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mayPlaySound } from '../../src/domain/notification-sound';
import { arrivedEntries, badgeLabel, buildNotifications, entryKey, notificationAddress, playsSound, readEntryRefs,
  showsToast,
  stackToasts, titleWithCount, type NotificationEntry, type TabState } from '../../src/domain/notifications';

const at = (minute: number) => `2026-12-04T10:${String(minute).padStart(2, '0')}:00.000000Z`;
const announcement = (id: string, minute: number, unread: boolean): NotificationEntry & { unread: boolean } =>
  ({ kind: 'announcement', id, title: `A${id}`, preview: '', createdAt: at(minute), unread });
const direct = (partnerId: string, minute: number, count: number): NotificationEntry & { unread: boolean } => ({
  kind: 'direct', partner: { id: partnerId, nickname: 'Ben', firstName: '', lastName: '', initials: 'B', isAdmin: false },
  count, lastMessageId: '5', preview: 'Hi', createdAt: at(minute), unread: count > 0,
});

test('buildNotifications: Ungelesenes steht unter Neu, Gelesenes unter Früher, jeweils neueste zuerst.', () => {
  const { fresh, earlier } = buildNotifications([
    announcement('1', 1, true), direct('2', 5, 3), announcement('3', 3, false), direct('4', 9, 0),
  ]);
  assert.deepEqual(fresh.map(entryKey), ['direct:2', 'announcement:1']);
  assert.deepEqual(earlier.map(entryKey), ['direct:4', 'announcement:3']);
  assert.equal(fresh[0]!.kind === 'direct' && fresh[0]!.count, 3);
  assert.ok(!('unread' in fresh[0]!));
});

test('buildNotifications: Früher behält nur die neuesten 20, Neu alles.', () => {
  const many = (unread: boolean) => Array.from({ length: 25 }, (_, index) => announcement(String(index + 1), index, unread));
  assert.equal(buildNotifications(many(true)).fresh.length, 25);
  const { earlier } = buildNotifications(many(false));
  assert.equal(earlier.length, 20);
  assert.equal(entryKey(earlier[0]!), 'announcement:25');
  assert.equal(entryKey(earlier.at(-1)!), 'announcement:6');
});

for (const [count, label] of [[1, '1'], [9, '9'], [10, '9+'], [120, '9+']] as const) {
  test(`badgeLabel: ${count} zeigt ${label}.`, () => assert.equal(badgeLabel(count), label));
}

for (const [title, count, expected] of [
  ['Chat – ColdOak LAN', 3, '(3) Chat – ColdOak LAN'],
  ['(3) Chat – ColdOak LAN', 1, '(1) Chat – ColdOak LAN'],
  ['(12) ColdOak LAN', 0, 'ColdOak LAN'],
  ['ColdOak LAN', 0, 'ColdOak LAN'],
] as const) {
  test(`titleWithCount: „${title}“ mit ${count} ergibt „${expected}“.`, () =>
    assert.equal(titleWithCount(title, count), expected));
}

test('readEntryRefs: nimmt Nachrichten und Ankündigungen an.', () => {
  const refs = [{ kind: 'message', messageId: '4' }, { kind: 'announcement', id: '9' }];
  assert.deepEqual(readEntryRefs(refs), refs);
});

for (const [name, value] of [
  ['kein Array', { kind: 'announcement', id: '1' }],
  ['leer', []],
  ['zu viele', Array.from({ length: 101 }, () => ({ kind: 'announcement', id: '1' }))],
  ['unbekannte Art', [{ kind: 'room', id: '1' }]],
  ['Nachricht ohne messageId', [{ kind: 'message', id: '1' }]],
  ['Zahl als Id', [{ kind: 'announcement', id: 1 }]],
  ['ein Eintrag falsch', [{ kind: 'announcement', id: '1' }, null]],
] as const) {
  test(`readEntryRefs: ${name} wird abgelehnt.`, () => assert.equal(readEntryRefs(value), null));
}

const state = (...entries: (NotificationEntry & { unread: boolean })[]) => buildNotifications(entries);

test('arrivedEntries: Der erste Stand eines Tabs ist der Ausgangspunkt.', () => {
  assert.deepEqual(arrivedEntries(null, state(announcement('1', 1, true), direct('2', 2, 3))).arrived, []);
});

test('arrivedEntries: meldet neue Einträge und neue Nachrichten eines Gesprächs, die älteste zuerst.', () => {
  const start = arrivedEntries(null, state(direct('2', 2, 1), direct('3', 3, 0))).seen;
  const next = arrivedEntries(start, state(direct('2', 5, 2), direct('3', 4, 1), announcement('1', 6, true)));
  assert.deepEqual(next.arrived.map(entryKey), ['direct:3', 'direct:2', 'announcement:1']);
  assert.deepEqual(arrivedEntries(next.seen, state(direct('2', 5, 2), announcement('1', 6, true))).arrived, []);
});

test('arrivedEntries: Gelesenes, Entferntes und erneut Veröffentlichtes kommt nicht noch einmal an.', () => {
  const start = arrivedEntries(null, state(direct('2', 5, 2), announcement('1', 1, true))).seen;
  // The newest message was removed, and the announcement is withdrawn for a moment.
  const removed = arrivedEntries(start, state(direct('2', 4, 1)));
  assert.deepEqual(removed.arrived, []);
  assert.deepEqual(arrivedEntries(removed.seen, state(direct('2', 4, 0), announcement('1', 1, true))).arrived, []);
});

for (const [name, current, arrived, held, expected] of [
  ['Der neueste steht vorn', ['a'], ['b'], null, ['b', 'a']],
  ['Eine weitere Nachricht holt den Toast des Gesprächs nach vorn', ['b', 'a'], ['a'], null, ['a', 'b']],
  ['Höchstens drei, der älteste fällt weg', ['c', 'b', 'a'], ['d'], null, ['d', 'c', 'b']],
  ['Mehrere auf einmal: der letzte vorn', [], ['a', 'b'], null, ['b', 'a']],
  ['Der gehaltene bleibt vorn', ['c', 'b', 'a'], ['d'], 'c', ['c', 'd', 'b']],
  ['Ein verschwundener wird nicht gehalten', ['a'], ['b'], 'x', ['b', 'a']],
] as const) {
  test(`stackToasts: ${name}.`, () => assert.deepEqual(stackToasts(current, arrived, held), expected));
}

const tab = (id: string, activeAt: number, path = '/', visible = true): TabState => ({ id, activeAt, path, visible });
const target = '/chat/direct/2';
for (const [name, own, others, expected] of [
  ['der einzige sichtbare Tab', tab('a', 1), [], true],
  ['der zuletzt aktive sichtbare Tab', tab('a', 5), [tab('b', 3)], true],
  ['ein früher benutzter Tab nicht', tab('a', 3), [tab('b', 5)], false],
  ['ein später benutzter, aber verdeckter Tab zählt nicht', tab('a', 3), [tab('b', 5, '/', false)], true],
  ['ein verdeckter Tab nie', tab('a', 9, '/', false), [], false],
  ['nicht für das offene Gespräch', tab('a', 9, target), [], false],
  ['nicht, wenn ein anderes sichtbares Fenster das Gespräch zeigt', tab('a', 9), [tab('b', 3, target)], false],
  ['ein verdecktes Gespräch hindert nicht', tab('a', 9), [tab('b', 3, target, false)], true],
] as const) {
  test(`showsToast: ${name}.`, () => assert.equal(showsToast(own, others, target), expected));
}

test('showsToast: Bei gleicher Zeit zeigt genau ein Tab.', () => {
  const [a, b] = [tab('a', 1), tab('b', 1)];
  assert.deepEqual([showsToast(a, [b], target), showsToast(b, [a], target)], [true, false]);
});

for (const [name, own, others, expected] of [
  ['der einzige sichtbare Tab spielt', tab('a', 1), [], true],
  ['der zuletzt benutzte sichtbare spielt', tab('a', 2), [tab('b', 1)], true],
  ['ein früher benutzter schweigt', tab('a', 1), [tab('b', 2)], false],
  ['ein verdeckter schweigt, solange einer sichtbar ist', tab('a', 9, '/', false), [tab('b', 1)], false],
  ['ohne sichtbaren spielt der zuletzt benutzte', tab('a', 9, '/', false), [tab('b', 3, '/', false)], true],
  ['ohne sichtbaren schweigen die anderen', tab('a', 3, '/', false), [tab('b', 9, '/', false)], false],
  ['nicht, wenn ein sichtbares Fenster das Ziel zeigt', tab('a', 9), [tab('b', 3, target)], false],
  ['ein verdecktes Ziel hindert nicht', tab('a', 9, target, false), [], true],
] as const) {
  test(`playsSound: ${name}.`, () => assert.equal(playsSound(own, others, target), expected));
}

test('playsSound: Bei gleicher Zeit spielt genau ein Tab, auch wenn keiner sichtbar ist.', () => {
  const [a, b] = [tab('a', 0, '/', false), tab('b', 0, '/', false)];
  assert.deepEqual([playsSound(a, [b], target), playsSound(b, [a], target)], [true, false]);
});

for (const [name, lastAt, expected] of [
  ['der erste Ton spielt', null, true],
  ['kurz danach bleibt es still', 9_000, false],
  ['knapp vor Ablauf bleibt es still', 7_001, false],
  ['nach drei Sekunden spielt wieder einer', 7_000, true],
  ['eine zurückgestellte Uhr sperrt nicht', 60_000, true],
] as const) {
  test(`mayPlaySound: ${name}.`, () => assert.equal(mayPlaySound(lastAt, 10_000), expected));
}

test('notificationAddress: führt zum Gespräch bzw. zur Ankündigung.', () => {
  assert.equal(notificationAddress(direct('2', 1, 1)), '/chat/direct/2');
  assert.equal(notificationAddress(announcement('7', 1, true)), '/announcements/7');
});
