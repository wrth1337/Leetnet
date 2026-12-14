import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  groupLabel, isReservedGroupName, labelGroups, maximumGroupNameLength, normalizeGroupName,
} from '../../src/domain/group-name';

test('Group names are trimmed and limited', () => {
  assert.equal(normalizeGroupName('  Küche '), 'Küche');
  assert.equal(normalizeGroupName('   '), null);
  assert.equal(normalizeGroupName(42), null);
  assert.equal(normalizeGroupName('a\0b'), null);
  assert.equal(normalizeGroupName('x'.repeat(maximumGroupNameLength)), 'x'.repeat(maximumGroupNameLength));
  assert.equal(normalizeGroupName('x'.repeat(maximumGroupNameLength + 1)), null);
});

test("A default group appears under the language's name, a renamed one under its own", () => {
  assert.equal(groupLabel('en', { name: 'Teilnehmer', defaultName: 'participants' }), 'Participants');
  assert.equal(groupLabel('de', { name: 'Teilnehmer', defaultName: 'participants' }), 'Teilnehmer');
  assert.equal(groupLabel('en', { name: 'Admin', defaultName: 'admin' }), 'Admin');
  assert.equal(groupLabel('en', { name: 'Crew', defaultName: null }), 'Crew');
  assert.equal(groupLabel('en', { name: 'Gäste', defaultName: null }), 'Gäste');
});

test('Groups are sorted by the displayed name', () => {
  const groups = [
    { name: 'Teilnehmer', defaultName: 'participants' as const },
    { name: 'Orga', defaultName: null },
    { name: 'Admin', defaultName: 'admin' as const },
  ];
  assert.deepEqual(labelGroups('en', groups).map((group) => group.name), ['Admin', 'Orga', 'Participants']);
  assert.deepEqual(labelGroups('de', groups).map((group) => group.name), ['Admin', 'Orga', 'Teilnehmer']);
});

test('The system names of both languages are reserved for other groups, case-insensitively', () => {
  for (const name of ['Admin', 'admin', 'Teilnehmer', 'TEILNEHMER', 'Participants', 'participants']) {
    assert.equal(isReservedGroupName(name), true, name);
  }
  for (const name of ['Orga', 'Teilnehmerinnen', 'Admins']) assert.equal(isReservedGroupName(name), false, name);
});
