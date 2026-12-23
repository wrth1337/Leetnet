import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatTarget } from '../../src/domain/chat-permissions';
import { acceptMentions, guessMentionIds, insertMention, mentionQueryAt, maximumMentions, readMentionIds, splitMentions, type Mention } from '../../src/domain/mentions';

const crew = { id: '3', isAdminGroup: false, joinedAt: '2026-01-01T00:00:00.000000Z' };
const candidate = (id: string, nickname: string, groups: (typeof crew)[] = [crew], active = true) => ({ id, nickname, active, groups });

const general: ChatTarget = { kind: 'room', isSystem: true, grants: [] };
const crewOnly: ChatTarget = { kind: 'room', isSystem: false, grants: [{ groupId: '3', access: 'read' }] };
const accepted = (text: string, target: ChatTarget, ...candidates: ReturnType<typeof candidate>[]) =>
  acceptMentions(text, '1', target, candidates).map(({ accountId }) => accountId);

test('Only a list of valid ids counts as mentions, each id once and at most the limit.', () => {
  assert.deepEqual(readMentionIds(['5', '6', '5']), ['5', '6']);
  assert.deepEqual(readMentionIds(['5', 6, '0', 'x', null, '-1', '12345678901234567890']), ['5']);
  assert.deepEqual(readMentionIds('5'), []);
  assert.deepEqual(readMentionIds(undefined), []);
  const many = Array.from({ length: 50 }, (_, index) => String(index + 1));
  assert.equal(readMentionIds(many).length, maximumMentions);
});

test('A mention stays when the text names the nickname and the account may read the room.', () => {
  assert.deepEqual(accepted('Hallo @Benno, komm!', general, candidate('2', 'Benno')), ['2']);
  assert.deepEqual(accepted('@Benno', general, candidate('2', 'Benno')), ['2']);
  assert.deepEqual(accepted('Hallo @Benno Winter!', general, candidate('2', 'Benno Winter')), ['2']);
});

test('A mention goes when the text does not name the account as a whole word.', () => {
  assert.deepEqual(accepted('Hallo Benno', general, candidate('2', 'Benno')), []);
  assert.deepEqual(accepted('Hallo @Bennos', general, candidate('2', 'Benno')), []);
  assert.deepEqual(accepted('mail@Benno', general, candidate('2', 'Benno')), []);
  assert.deepEqual(accepted('Hallo @Ben', general, candidate('2', 'Benno')), []);
  assert.deepEqual(accepted('Hallo @benno', general, candidate('2', 'Benno')), []);
  assert.deepEqual(accepted('Hallo @A.B', general, candidate('2', 'A+B')), []);
  assert.deepEqual(accepted('Hallo @AxB', general, candidate('2', 'A.B')), []);
  assert.deepEqual(accepted('Hallo @A.B!', general, candidate('2', 'A.B')), ['2']);
});

test('Nobody is mentioned without read access, when deactivated, in themselves or in a direct conversation.', () => {
  const outsider = candidate('2', 'Benno', []);
  assert.deepEqual(accepted('@Benno', crewOnly, outsider), []);
  assert.deepEqual(accepted('@Benno', crewOnly, candidate('2', 'Benno')), ['2']);
  assert.deepEqual(accepted('@Benno', general, candidate('2', 'Benno', [crew], false)), []);
  assert.deepEqual(accepted('@Anna', general, candidate('1', 'Anna')), []);
  assert.deepEqual(accepted('@Benno', { kind: 'direct', participantIds: ['1', '2'] }, candidate('2', 'Benno')), []);
});

test('A mentioned account counts once and the others are checked one by one.', () => {
  assert.deepEqual(
    accepted('@Benno und @Tina und @Benno', crewOnly, candidate('2', 'Benno'), candidate('4', 'Tina', []), candidate('5', 'Paul')),
    ['2'],
  );
});

const benno: Mention = { id: '2', nickname: 'Benno', writtenAs: 'Benno' };
const text = (segments: ReturnType<typeof splitMentions>) => segments.map(({ text: part, mention }) => mention ? `[${part}→${mention.nickname}]` : part).join('');

test('The view marks every place that names a mentioned account and shows the current nickname.', () => {
  assert.equal(text(splitMentions('Hi @Benno und @Benno!', [benno])), 'Hi [@Benno→Benno] und [@Benno→Benno]!');
  const renamed = { ...benno, nickname: 'Benni' };
  assert.equal(text(splitMentions('Hi @Benno!', [renamed])), 'Hi [@Benno→Benni]!');
  assert.deepEqual(splitMentions('Hi @Benno!', [renamed]).filter(({ mention }) => mention).map(({ mention }) => mention?.id), ['2']);
});

test('The view leaves everything else as typed.', () => {
  assert.equal(text(splitMentions('Hi @Bennos und Benno', [benno])), 'Hi @Bennos und Benno');
  assert.equal(text(splitMentions('Hi', [])), 'Hi');
  assert.equal(text(splitMentions('Hi @Tina', [benno])), 'Hi @Tina');
  assert.equal(text(splitMentions('(@Benno)', [benno])), '([@Benno→Benno])');
});

test('The longest name wins where two start in the same place, and names with special characters match literally.', () => {
  const both = [benno, { id: '3', nickname: 'Benno Winter', writtenAs: 'Benno Winter' }];
  assert.equal(text(splitMentions('@Benno Winter, hi', both)), '[@Benno Winter→Benno Winter], hi');
  assert.equal(text(splitMentions('@Benno, hi', both)), '[@Benno→Benno], hi');
  const dotted: Mention = { id: '4', nickname: 'A.B', writtenAs: 'A.B' };
  assert.equal(text(splitMentions('@AxB @A.B', [dotted])), '@AxB [@A.B→A.B]');
});

test('The client guesses the people a text names from those it knows, once each.', () => {
  const people = [{ id: '2', nickname: 'Benno' }, { id: '2', nickname: 'Benno' }, { id: '3', nickname: 'Tina' }];
  assert.deepEqual(guessMentionIds('@Benno, @Benno und @Tina', people), ['2', '3']);
  assert.deepEqual(guessMentionIds('Benno und @Bennos', people), []);
  assert.deepEqual(guessMentionIds('@Benno', []), []);
});

test('A name is typed where an @ follows white space or starts the text and the caret stands behind it.', () => {
  assert.deepEqual(mentionQueryAt('@', 1), { start: 0, query: '' });
  assert.deepEqual(mentionQueryAt('Hallo @Be', 9), { start: 6, query: 'Be' });
  assert.deepEqual(mentionQueryAt('Hallo\n@Be', 9), { start: 6, query: 'Be' });
  assert.deepEqual(mentionQueryAt('Hallo @Be und', 9), { start: 6, query: 'Be' });
  assert.equal(mentionQueryAt('mail@Be', 7), null);
  assert.equal(mentionQueryAt('Hallo @Ben und', 14), null);
  assert.equal(mentionQueryAt('Hallo Ben', 9), null);
});

test('A chosen nickname replaces the typed part and leaves a single space behind it.', () => {
  assert.deepEqual(insertMention('Hallo @Be', 6, 9, 'Benno'), { text: 'Hallo @Benno ', caret: 13 });
  assert.deepEqual(insertMention('Hallo @Be und', 6, 9, 'Benno'), { text: 'Hallo @Benno und', caret: 13 });
});
