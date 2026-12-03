import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sortParticipants } from '../../src/domain/participant-sort';

const people = [
  { nickname: 'bwirth', firstName: 'Benjamin', lastName: 'Wirth' },
  { nickname: 'Äpfel', firstName: 'Anna', lastName: 'Zander' },
  { nickname: 'Koch10', firstName: 'Karla', lastName: 'Koch' },
  { nickname: 'Koch2', firstName: 'Kai', lastName: 'Koch' },
];
const nicknames = (list: readonly { nickname: string }[]) => list.map((person) => person.nickname);
const never = () => false;

test('Nickname: ohne Beachtung der Schreibweise, Zahlen nach Wert, Umlaute bei ihrem Grundbuchstaben.', () => {
  assert.deepEqual(nicknames(sortParticipants(people, { key: 'nickname', direction: 'asc' }, never)), ['Äpfel', 'bwirth', 'Koch2', 'Koch10']);
  assert.deepEqual(nicknames(sortParticipants(people, { key: 'nickname', direction: 'desc' }, never)), ['Koch10', 'Koch2', 'bwirth', 'Äpfel']);
});

test('Name: erst Nachname, dann Vorname.', () => {
  assert.deepEqual(nicknames(sortParticipants(people, { key: 'name', direction: 'asc' }, never)), ['Koch2', 'Koch10', 'bwirth', 'Äpfel']);
});

test('Mitgliedschaft: Mitglieder zuerst, Gleichstand nach Nickname; die Eingabe bleibt unverändert.', () => {
  const members = new Set(['Koch10', 'Äpfel']);
  const sorted = sortParticipants(people, { key: 'member', direction: 'asc' }, (person) => members.has(person.nickname));
  assert.deepEqual(nicknames(sorted), ['Äpfel', 'Koch10', 'bwirth', 'Koch2']);
  const reversed = sortParticipants(people, { key: 'member', direction: 'desc' }, (person) => members.has(person.nickname));
  assert.deepEqual(nicknames(reversed), ['bwirth', 'Koch2', 'Äpfel', 'Koch10']);
  assert.deepEqual(nicknames(people), ['bwirth', 'Äpfel', 'Koch10', 'Koch2']);
});
