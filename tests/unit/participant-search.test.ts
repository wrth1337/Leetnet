import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterParticipants } from '../../src/domain/participant-search';

const participants = [
  { nickname: 'BWirth', firstName: 'Benjamin', lastName: 'Wirth', status: 'active' as const },
  { nickname: 'BWirth2', firstName: 'Britta', lastName: 'Wirth', status: 'disabled' as const },
  { nickname: 'ÄMüller', firstName: 'Änne', lastName: 'Müller', status: 'active' as const },
];
const nicknames = (query: string, status: 'all' | 'active' | 'disabled' = 'all') =>
  filterParticipants(participants, { query, status }).map((p) => p.nickname);

test('Die Suche findet Nickname, Vor-, Nachname und vollen Namen ohne Beachtung der Schreibweise.', () => {
  assert.deepEqual(nicknames('bwirth'), ['BWirth', 'BWirth2']);
  assert.deepEqual(nicknames('benjamin'), ['BWirth']);
  assert.deepEqual(nicknames('Benjamin Wirth'), ['BWirth']);
  assert.deepEqual(nicknames('  müller '), ['ÄMüller']);
  assert.deepEqual(nicknames('ä'), ['ÄMüller']);
});

test('Eine leere Suche zeigt alle, der Statusfilter schränkt exakt ein, und ohne Treffer bleibt die Liste leer.', () => {
  assert.equal(nicknames('   ').length, 3);
  assert.deepEqual(nicknames('', 'disabled'), ['BWirth2']);
  assert.deepEqual(nicknames('wirth', 'active'), ['BWirth']);
  assert.deepEqual(nicknames('Meier'), []);
});

test('Der Gruppenfilter zeigt nur Mitglieder der Gruppe und gilt zusammen mit Suche und Status.', () => {
  const grouped = participants.map((participant, index) => ({ ...participant, groupIds: index === 2 ? ['1'] : ['1', '2'] }));
  const found = (query: string, status: 'all' | 'active', groupId: string | null) =>
    filterParticipants(grouped, { query, status, groupId }).map((p) => p.nickname);
  assert.deepEqual(found('', 'all', '2'), ['BWirth', 'BWirth2']);
  assert.deepEqual(found('', 'active', '2'), ['BWirth']);
  assert.deepEqual(found('müller', 'all', '2'), []);
  assert.equal(found('', 'all', null).length, 3);
  assert.deepEqual(found('', 'all', '9'), []);
});
