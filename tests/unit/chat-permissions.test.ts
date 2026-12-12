import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canAccessChat, chatAccess, partnerChatAccess, readableSince, type ChatAccess, type ChatTarget } from '../../src/domain/chat-permissions';

const adminGroup = { joinedAt: '2026-01-01T00:00:00.000000Z', id: '1', isAdminGroup: true };
const orga = { joinedAt: '2026-01-01T00:00:00.000000Z', id: '2', isAdminGroup: false };
const crew = { joinedAt: '2026-01-01T00:00:00.000000Z', id: '3', isAdminGroup: false };
const kitchen = { joinedAt: '2026-01-01T00:00:00.000000Z', id: '4', isAdminGroup: false };

const account = (id: string, groups: (typeof orga)[] = [], active = true) => ({ id, active, groups });

const anna = account('10');
const ben = account('11');
const third = account('12', [crew]);
const admin = account('13', [adminGroup]);
const reader = account('14', [crew]);
const writer = account('15', [orga]);
const readerAndWriter = account('16', [crew, orga]);
const ungrouped = account('17');

const direct: ChatTarget = { kind: 'direct', participantIds: ['10', '11'] };
const general: ChatTarget = { kind: 'room', isSystem: true, grants: [] };
// "Orga-Infos": everyone in Crew reads, Orga writes.
const orgaInfo: ChatTarget = {
  kind: 'room',
  isSystem: false,
  grants: [{ groupId: '3', access: 'read' }, { groupId: '2', access: 'write' }],
};
const ungrantedRoom: ChatTarget = { kind: 'room', isSystem: false, grants: [{ groupId: '4', access: 'write' }] };

const cases: { name: string; actor: Parameters<typeof chatAccess>[0]; chat: ChatTarget; expected: ChatAccess }[] = [
  { name: 'first direct partner reads and writes', actor: anna, chat: direct, expected: 'write' },
  { name: 'second direct partner reads and writes', actor: ben, chat: direct, expected: 'write' },
  { name: 'direct partner matches with a numeric id', actor: { ...ben, id: 11 }, chat: direct, expected: 'write' },
  { name: 'a conversation with oneself is rejected', actor: anna, chat: { kind: 'direct', participantIds: ['10', '10'] }, expected: 'none' },
  { name: 'active partner keeps writing after the other partner was deactivated', actor: ben, chat: direct, expected: 'write' },
  { name: 'uninvolved participant cannot open a direct conversation', actor: third, chat: direct, expected: 'none' },
  { name: 'uninvolved admin cannot open a direct conversation', actor: admin, chat: direct, expected: 'none' },
  { name: 'room reader only reads', actor: reader, chat: orgaInfo, expected: 'read' },
  { name: 'room writer reads and writes', actor: writer, chat: orgaInfo, expected: 'write' },
  { name: 'admin without a room grant may do everything', actor: admin, chat: ungrantedRoom, expected: 'moderate' },
  { name: 'admin moderates the system room', actor: admin, chat: general, expected: 'moderate' },
  { name: 'two groups with different levels add up to the higher one', actor: readerAndWriter, chat: orgaInfo, expected: 'write' },
  { name: 'losing the writing group leaves the reading group', actor: account('16', [crew]), chat: orgaInfo, expected: 'read' },
  { name: 'account without groups reads and writes the system room', actor: ungrouped, chat: general, expected: 'write' },
  { name: 'account without groups has no access to a granted room', actor: ungrouped, chat: orgaInfo, expected: 'none' },
  { name: 'group without a grant for the room gives no access', actor: reader, chat: ungrantedRoom, expected: 'none' },
  { name: 'deactivated direct partner is rejected', actor: account('10', [], false), chat: direct, expected: 'none' },
  { name: 'deactivated account is rejected in the system room', actor: account('17', [], false), chat: general, expected: 'none' },
  { name: 'deactivated room writer is rejected', actor: account('15', [orga], false), chat: orgaInfo, expected: 'none' },
  { name: 'deactivated admin is rejected', actor: account('13', [adminGroup], false), chat: ungrantedRoom, expected: 'none' },
  { name: 'missing account is rejected', actor: null, chat: general, expected: 'none' },
];

const actionsAllowedBy: Record<ChatAccess, { read: boolean; write: boolean; moderate: boolean }> = {
  none: { read: false, write: false, moderate: false },
  read: { read: true, write: false, moderate: false },
  write: { read: true, write: true, moderate: false },
  moderate: { read: true, write: true, moderate: true },
};

for (const { name, actor, chat, expected } of cases) {
  test(`Chat access: ${name}`, () => {
    assert.equal(chatAccess(actor, chat), expected);
    const allowed = actionsAllowedBy[expected];
    for (const action of ['read', 'write', 'moderate'] as const) {
      assert.equal(canAccessChat(actor, chat, action), allowed[action], action);
    }
  });
}

test('Chat access: a kitchen grant does not leak into a room granted to other groups', () => {
  assert.equal(chatAccess(account('18', [kitchen]), orgaInfo), 'none');
  assert.equal(chatAccess(account('18', [kitchen]), ungrantedRoom), 'write');
});

test('Chat access: a new conversation needs another, active partner; an existing one stays readable', () => {
  const active = { id: '11', active: true };
  const gone = { id: '11', active: false };
  assert.equal(partnerChatAccess(anna, active, false), 'write');
  assert.equal(partnerChatAccess(anna, active, true), 'write');
  assert.equal(partnerChatAccess(anna, gone, false), 'none');
  assert.equal(partnerChatAccess(anna, gone, true), 'read');
  assert.equal(partnerChatAccess(anna, { id: '10', active: true }, false), 'none');
  assert.equal(partnerChatAccess(account('10', [], false), active, true), 'none');
});

const early = '2026-12-04T10:00:00.000000Z';
const middle = '2026-12-04T11:00:00.000000Z';
const late = '2026-12-04T12:00:00.000000Z';
const joined = (group: typeof orga, joinedAt: string) => ({ ...group, joinedAt });
const granted = (...grants: [string, string][]): ChatTarget => ({
  kind: 'room', isSystem: false, grants: grants.map(([groupId, grantedAt]) => ({ groupId, access: 'read', grantedAt })),
});

const sinceCases: { name: string; groups: ReturnType<typeof joined>[]; chat: ChatTarget; expected: string | null }[] = [
  { name: 'a grant after joining decides', groups: [joined(orga, early)], chat: granted(['2', late]), expected: late },
  { name: 'joining after the grant decides', groups: [joined(orga, late)], chat: granted(['2', early]), expected: late },
  { name: 'the earliest of two ways in counts', groups: [joined(orga, late), joined(crew, early)],
    chat: granted(['2', early], ['3', middle]), expected: middle },
  { name: 'grants of other groups do not matter', groups: [joined(orga, middle)], chat: granted(['3', early], ['2', early]), expected: middle },
  { name: 'an admin reads since joining the admin group', groups: [joined(adminGroup, middle)], chat: granted(), expected: middle },
  { name: 'an older grant of an admin stays the bound', groups: [joined(adminGroup, late), joined(orga, early)],
    chat: granted(['2', early]), expected: early },
  { name: 'the system room has no bound, even for a new admin', groups: [joined(adminGroup, late)], chat: general, expected: null },
  { name: 'a direct conversation has no bound', groups: [joined(orga, late)], chat: direct, expected: null },
];

for (const { name, groups, chat, expected } of sinceCases) {
  test(`readableSince: ${name}.`, () => assert.equal(readableSince(account('10', groups), chat), expected));
}
