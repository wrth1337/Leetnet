import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mayPlaySound } from '../../src/domain/notification-sound';
import { arrivedEntries, badgeLabel, buildNotifications, entryKey, mentionTitle, notificationAddress, readEntryRefOf, playsSound, readEntryRefs,
  isConnectionId, readingChangesBell, showsToast,
  stackToasts, tabTitleCount, titleWithCount, type NotificationEntry, type TabState } from '../../src/domain/notifications';

const at = (minute: number) => `2026-12-04T10:${String(minute).padStart(2, '0')}:00.000000Z`;
const announcement = (id: string, minute: number, unread: boolean): NotificationEntry & { unread: boolean } =>
  ({ kind: 'announcement', id, title: `A${id}`, preview: '', createdAt: at(minute), unread });
const direct = (partnerId: string, minute: number, count: number): NotificationEntry & { unread: boolean } => ({
  kind: 'direct', partner: { id: partnerId, nickname: 'Ben', firstName: '', lastName: '', initials: 'B', isAdmin: false },
  count, lastMessageId: '5', preview: 'Hi', createdAt: at(minute), unread: count > 0,
});

test('buildNotifications: unread items are under New, read ones under Earlier, each newest first.', () => {
  const { fresh, earlier } = buildNotifications([
    announcement('1', 1, true), direct('2', 5, 3), announcement('3', 3, false), direct('4', 9, 0),
  ]);
  assert.deepEqual(fresh.map(entryKey), ['direct:2', 'announcement:1']);
  assert.deepEqual(earlier.map(entryKey), ['direct:4', 'announcement:3']);
  assert.equal(fresh[0]!.kind === 'direct' && fresh[0]!.count, 3);
  assert.ok(!('unread' in fresh[0]!));
});

test('buildNotifications: Earlier keeps only the newest 20, New everything.', () => {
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
  test(`titleWithCount: "${title}" with ${count} gives "${expected}".`, () =>
    assert.equal(titleWithCount(title, count), expected));
}

test('tabTitleCount: a direct conversation in the bell is not counted a second time.', () => {
  const fresh = [{ kind: 'direct' }, { kind: 'mention' }, { kind: 'announcement' }, { kind: 'invitation' }] as NotificationEntry[];
  assert.equal(tabTitleCount(3, fresh), 5);
  assert.equal(tabTitleCount(0, []), 0);
});

test('readEntryRefs: accepts messages and announcements.', () => {
  const refs = [{ kind: 'message', messageId: '4' }, { kind: 'announcement', id: '9' }];
  assert.deepEqual(readEntryRefs(refs), refs);
});

for (const [name, value] of [
  ['not an array', { kind: 'announcement', id: '1' }],
  ['leer', []],
  ['too many', Array.from({ length: 101 }, () => ({ kind: 'announcement', id: '1' }))],
  ['unknown kind', [{ kind: 'room', id: '1' }]],
  ['message without messageId', [{ kind: 'message', id: '1' }]],
  ['number as ID', [{ kind: 'announcement', id: 1 }]],
  ['one entry wrong', [{ kind: 'announcement', id: '1' }, null]],
] as const) {
  test(`readEntryRefs: ${name} is rejected.`, () => assert.equal(readEntryRefs(value), null));
}

const state = (...entries: (NotificationEntry & { unread: boolean })[]) => buildNotifications(entries);

test("arrivedEntries: a tab's first state is the starting point.", () => {
  assert.deepEqual(arrivedEntries(null, state(announcement('1', 1, true), direct('2', 2, 3))).arrived, []);
});

test('arrivedEntries: signals new entries and new messages of a conversation, oldest first.', () => {
  const start = arrivedEntries(null, state(direct('2', 2, 1), direct('3', 3, 0))).seen;
  const next = arrivedEntries(start, state(direct('2', 5, 2), direct('3', 4, 1), announcement('1', 6, true)));
  assert.deepEqual(next.arrived.map(entryKey), ['direct:3', 'direct:2', 'announcement:1']);
  assert.deepEqual(arrivedEntries(next.seen, state(direct('2', 5, 2), announcement('1', 6, true))).arrived, []);
});

test('arrivedEntries: read, removed and republished items do not arrive again.', () => {
  const start = arrivedEntries(null, state(direct('2', 5, 2), announcement('1', 1, true))).seen;
  // The newest message was removed, and the announcement is withdrawn for a moment.
  const removed = arrivedEntries(start, state(direct('2', 4, 1)));
  assert.deepEqual(removed.arrived, []);
  assert.deepEqual(arrivedEntries(removed.seen, state(direct('2', 4, 0), announcement('1', 1, true))).arrived, []);
});

for (const [name, current, arrived, held, expected] of [
  ['the newest comes first', ['a'], ['b'], null, ['b', 'a']],
  ["another message brings the conversation's toast to the front", ['b', 'a'], ['a'], null, ['a', 'b']],
  ['at most three, the oldest drops out', ['c', 'b', 'a'], ['d'], null, ['d', 'c', 'b']],
  ['several at once: the last one first', [], ['a', 'b'], null, ['b', 'a']],
  ['the held one stays in front', ['c', 'b', 'a'], ['d'], 'c', ['c', 'd', 'b']],
  ['a vanished one is not kept', ['a'], ['b'], 'x', ['b', 'a']],
] as const) {
  test(`stackToasts: ${name}.`, () => assert.deepEqual(stackToasts(current, arrived, held), expected));
}

const tab = (id: string, activeAt: number, path = '/', visible = true): TabState => ({ id, activeAt, path, visible });
const target = '/chat/direct/2';
for (const [name, own, others, expected] of [
  ['the only visible tab', tab('a', 1), [], true],
  ['the most recently active visible tab', tab('a', 5), [tab('b', 3)], true],
  ['not a tab used earlier', tab('a', 3), [tab('b', 5)], false],
  ['a later used but hidden tab does not count', tab('a', 3), [tab('b', 5, '/', false)], true],
  ['never a hidden tab', tab('a', 9, '/', false), [], false],
  ['not for the open conversation', tab('a', 9, target), [], false],
  ['not if another visible window shows the conversation', tab('a', 9), [tab('b', 3, target)], false],
  ['a hidden conversation does not prevent it', tab('a', 9), [tab('b', 3, target, false)], true],
] as const) {
  test(`showsToast: ${name}.`, () => assert.equal(showsToast(own, others, target), expected));
}

test('showsToast: at equal time exactly one tab shows it.', () => {
  const [a, b] = [tab('a', 1), tab('b', 1)];
  assert.deepEqual([showsToast(a, [b], target), showsToast(b, [a], target)], [true, false]);
});

for (const [name, own, others, expected] of [
  ['the only visible tab plays', tab('a', 1), [], true],
  ['the most recently used visible one plays', tab('a', 2), [tab('b', 1)], true],
  ['one used earlier stays silent', tab('a', 1), [tab('b', 2)], false],
  ['a hidden one stays silent while one is visible', tab('a', 9, '/', false), [tab('b', 1)], false],
  ['without a visible one the most recently used plays', tab('a', 9, '/', false), [tab('b', 3, '/', false)], true],
  ['without a visible one the others stay silent', tab('a', 3, '/', false), [tab('b', 9, '/', false)], false],
  ['not if a visible window shows the target', tab('a', 9), [tab('b', 3, target)], false],
  ['a hidden target does not prevent it', tab('a', 9, target, false), [], true],
] as const) {
  test(`playsSound: ${name}.`, () => assert.equal(playsSound(own, others, target), expected));
}

test('playsSound: at equal time exactly one tab plays, even if none is visible.', () => {
  const [a, b] = [tab('a', 0, '/', false), tab('b', 0, '/', false)];
  assert.deepEqual([playsSound(a, [b], target), playsSound(b, [a], target)], [true, false]);
});

for (const [name, lastAt, expected] of [
  ['the first sound plays', null, true],
  ['shortly after it stays silent', 9_000, false],
  ['just before the end it stays silent', 7_001, false],
  ['after three seconds one plays again', 7_000, true],
  ['a clock set back does not block', 60_000, true],
] as const) {
  test(`mayPlaySound: ${name}.`, () => assert.equal(mayPlaySound(lastAt, 10_000), expected));
}

test('notificationAddress: leads to the conversation or the announcement.', () => {
  assert.equal(notificationAddress(direct('2', 1, 1)), '/chat/direct/2');
  assert.equal(notificationAddress(announcement('7', 1, true)), '/announcements/7');
});

const mention = (count: number, isSystem = false) => ({
  kind: 'mention', room: { id: '7', name: 'Turniere', isSystem }, count, lastMessageId: '42', preview: 'Hi @Anna', createdAt: at(4),
  sender: { id: '2', nickname: 'Ben', firstName: '', lastName: '', initials: 'B', isAdmin: false },
}) as const;

test('mention entries: one per room, named by the room, leading to it and reading it up to the newest mention.', () => {
  assert.equal(entryKey(mention(3)), 'mention:7');
  assert.equal(notificationAddress(mention(3)), '/chat/rooms/7');
  assert.deepEqual(readEntryRefOf(mention(3)), { kind: 'message', messageId: '42' });
});

test('mentionTitle: one mention names the sender, several are counted per room, the system room has the name of the language.', () => {
  assert.equal(mentionTitle('de', mention(1)), 'Ben hat dich in Turniere erwähnt');
  assert.equal(mentionTitle('en', mention(3)), '3 mentions in Turniere');
  assert.equal(mentionTitle('de', mention(3, true)), '3 Erwähnungen in Allgemein');
  assert.equal(mentionTitle('en', mention(100, true)), '99+ mentions in General');
});

test('readingChangesBell: a direct conversation and a room with a mention are listed in the bell.', () => {
  const mention = { kind: 'mention', room: { id: '7', name: 'Turniere', isSystem: false } } as NotificationEntry;
  const feed = { fresh: [mention], earlier: [] };
  assert.equal(readingChangesBell(feed, { kind: 'direct', accountId: '7' }, false), true);
  assert.equal(readingChangesBell(feed, { kind: 'room', id: '7' }, false), true);
  assert.equal(readingChangesBell(feed, { kind: 'room', id: '8' }, false), false);
  // A mention that was just read, and a bell that has not loaded yet.
  assert.equal(readingChangesBell(feed, { kind: 'room', id: '8' }, true), true);
  assert.equal(readingChangesBell(null, { kind: 'room', id: '8' }, false), true);
});

test('isConnectionId: the ids of Socket.IO and nothing else.', () => {
  assert.equal(isConnectionId('Qm3_x-9AbCdEfGh1AAAB'), true);
  for (const value of ['', 'a b', 'account:1', 'x'.repeat(41), 7, undefined]) assert.equal(isConnectionId(value), false);
});
