import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bellCount, readUpTo, unreadCountOf, unreadLabel, unreadTotal, type ReadPosition, type Unread }
  from '../../src/domain/unread';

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

test('Zähler der Chatliste: je Raum und Gesprächspartner, in der Summe zusammen.', () => {
  const chats = [{ kind: 'room', id: '7', count: 3 }, { kind: 'direct', accountId: '7', count: 98 }] as const;
  assert.equal(unreadCountOf(chats, { kind: 'room', id: '7' }), 3);
  assert.equal(unreadCountOf(chats, { kind: 'direct', accountId: '7' }), 98);
  assert.equal(unreadCountOf(chats, { kind: 'room', id: '8' }), 0);
  assert.equal(unreadTotal(chats), 101);
});

for (const [count, label] of [[1, '1'], [99, '99'], [100, '99+']] as const) {
  test(`unreadLabel: ${count} erscheint als ${label}.`, () => assert.equal(unreadLabel(count), label));
}
