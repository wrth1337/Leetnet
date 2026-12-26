import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bellCount, countMessage, countRead, readUpTo, unreadCountOf, unreadLabel, unreadTotal,
  type CountedChat, type ReadPosition, type Unread } from '../../src/domain/unread';

// Which messages and announcements after a position count is part of the queries: tests/integration/unread.test.ts.
const at = (time: string) => `2026-12-04T${time}Z`;
const baseline = at('10:00:00.000000');
const startingAt = (createdAt: string) => ({ createdAt, id: '9223372036854775807' });

const upToCases: { name: string; since?: string; position?: ReadPosition; expected: ReadPosition }[] = [
  { name: 'without a position the baseline counts', expected: startingAt(baseline) },
  { name: 'a position after the baseline counts', position: { createdAt: at('11:00:00.000000'), id: '7' },
    expected: { createdAt: at('11:00:00.000000'), id: '7' } },
  { name: 'a position before the baseline is overtaken by it', position: { createdAt: at('09:00:00.000000'), id: '3' },
    expected: startingAt(baseline) },
  { name: 'a chat readable only later starts then', since: at('11:00:00.000000'), expected: startingAt(at('11:00:00.000000')) },
  { name: 'access from before the baseline changes nothing', since: at('09:00:00.000000'), expected: startingAt(baseline) },
  { name: 'a position from earlier access is overtaken by the new one', since: at('11:00:00.000000'),
    position: { createdAt: at('10:30:00.000000'), id: '7' }, expected: startingAt(at('11:00:00.000000')) },
];

for (const { name, since = null, position = null, expected } of upToCases) {
  test(`readUpTo: ${name}.`, () => assert.deepEqual(readUpTo(baseline, since, position), expected));
}

const bellCases: { name: string; unread: Unread; expected: number }[] = [
  { name: 'nothing unread shows nothing', unread: { chats: [], announcements: [] }, expected: 0 },
  { name: 'a conversation counts once, whatever its number of messages',
    unread: { chats: [{ kind: 'direct', id: '1', count: 3 }], announcements: [] }, expected: 1 },
  { name: 'room messages do not count', unread: { chats: [{ kind: 'room', id: '1', count: 5 }], announcements: [] }, expected: 0 },
  { name: 'conversations and announcements add up',
    unread: {
      chats: [{ kind: 'direct', id: '1', count: 1 }, { kind: 'direct', id: '2', count: 2 }, { kind: 'room', id: '1', count: 4 }],
      announcements: ['7'],
    }, expected: 3 },
];

for (const { name, unread, expected } of bellCases) {
  test(`bellCount: ${name}.`, () => assert.equal(bellCount(unread), expected));
}

test('Chat list counters: per room and conversation partner, together in the sum.', () => {
  const chats = [{ kind: 'room', id: '7', count: 3 }, { kind: 'direct', accountId: '7', count: 98 }] as const;
  assert.equal(unreadCountOf(chats, { kind: 'room', id: '7' }), 3);
  assert.equal(unreadCountOf(chats, { kind: 'direct', accountId: '7' }), 98);
  assert.equal(unreadCountOf(chats, { kind: 'room', id: '8' }), 0);
  assert.equal(unreadTotal(chats), 101);
});

for (const [count, label] of [[1, '1'], [99, '99'], [100, '99+']] as const) {
  test(`unreadLabel: ${count} appears as ${label}.`, () => assert.equal(unreadLabel(count), label));
}

const position = (second: number, id = String(second)): ReadPosition => ({ createdAt: at(`12:00:0${second}.000000`), id });
const room = { kind: 'room', id: '7' } as const;

test('countMessage: counts per chat, not what the server has counted, and stops at the cap.', () => {
  const loaded: CountedChat[] = [{ ...room, count: 2, counted: position(2) }];
  // Arrived while the counters loaded: already part of the number.
  assert.equal(countMessage(loaded, room, position(2)), loaded);
  assert.equal(unreadCountOf(countMessage(loaded, room, position(3)), room), 3);
  // Committed out of order, both after what the server counted.
  assert.equal(unreadCountOf(countMessage(countMessage(loaded, room, position(4)), room, position(3)), room), 4);
  // A conversation with the same id is another chat.
  const both = countMessage(loaded, { kind: 'direct', accountId: '7' }, position(1));
  assert.deepEqual([unreadCountOf(both, room), unreadCountOf(both, { kind: 'direct', accountId: '7' })], [2, 1]);
  assert.equal(unreadCountOf(countMessage([{ ...room, count: 100, counted: position(2) }], room, position(3)), room), 100);
});

test('countRead: with the messages after the position the number is exact.', () => {
  const loaded: CountedChat[] = [{ ...room, count: 100, counted: position(2) }];
  assert.deepEqual(countRead(loaded, room, position(3), []), []);
  assert.equal(unreadCountOf(countRead(loaded, room, position(1), [position(2), position(3)])!, room), 2);
  // They also restore a chat that was not listed, and are not counted a second time.
  const restored = countRead([], room, position(1), [position(2)])!;
  assert.equal(countMessage(restored, room, position(2)), restored);
});

test('countRead: without them only reading everything is known.', () => {
  const chats: CountedChat[] = [{ ...room, count: 2, counted: position(2), newest: position(4) }];
  assert.deepEqual(countRead(chats, room, position(4)), []);
  assert.equal(countRead(chats, room, position(3)), null);
  // The same time, a smaller id: the later message is left.
  assert.equal(countRead(chats, room, position(4, '3')), null);
  // Behind a capped number there may be more.
  assert.equal(countRead([{ ...room, count: 100, counted: position(2) }], room, position(5)), null);
  assert.deepEqual(countRead([], room, position(1)), []);
});
