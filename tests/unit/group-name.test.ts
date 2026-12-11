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

test('Eine Standardgruppe erscheint unter dem Namen der Sprache, eine umbenannte unter ihrem eigenen', () => {
  assert.equal(groupLabel('en', { name: 'Teilnehmer', defaultName: 'participants' }), 'Participants');
  assert.equal(groupLabel('de', { name: 'Teilnehmer', defaultName: 'participants' }), 'Teilnehmer');
  assert.equal(groupLabel('en', { name: 'Admin', defaultName: 'admin' }), 'Admin');
  assert.equal(groupLabel('en', { name: 'Crew', defaultName: null }), 'Crew');
  assert.equal(groupLabel('en', { name: 'Gäste', defaultName: null }), 'Gäste');
});

test('Die Gruppen sind nach dem angezeigten Namen sortiert', () => {
  const groups = [
    { name: 'Teilnehmer', defaultName: 'participants' as const },
    { name: 'Orga', defaultName: null },
    { name: 'Admin', defaultName: 'admin' as const },
  ];
  assert.deepEqual(labelGroups('en', groups).map((group) => group.name), ['Admin', 'Orga', 'Participants']);
  assert.deepEqual(labelGroups('de', groups).map((group) => group.name), ['Admin', 'Orga', 'Teilnehmer']);
});

test('Die Systemnamen beider Sprachen sind für andere Gruppen gesperrt, unabhängig von der Schreibweise', () => {
  for (const name of ['Admin', 'admin', 'Teilnehmer', 'TEILNEHMER', 'Participants', 'participants']) {
    assert.equal(isReservedGroupName(name), true, name);
  }
  for (const name of ['Orga', 'Teilnehmerinnen', 'Admins']) assert.equal(isReservedGroupName(name), false, name);
});
