import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPollEnded, normalizePollInput, normalizeVote, percentOfVoters, pollEndInPast, samePollContent, showsResult, type PollFields } from '../../src/domain/polls';

const fields = (change: Partial<PollFields> = {}): PollFields => ({ question: 'Was essen wir?', options: ['Pizza', 'Nudeln'], multiple: 'off', endsAt: '', ...change });
const now = new Date('2026-12-15T12:00:00Z');

test('A poll needs a question and two to eight distinct answers; blank answers are dropped.', () => {
  assert.deepEqual(normalizePollInput(fields({ options: [' Pizza ', '', 'Nudeln', '  '], multiple: 'on' })), {
    question: 'Was essen wir?', options: ['Pizza', 'Nudeln'], multiple: true, endsAt: null,
  });
  assert.equal(normalizePollInput(fields({ question: '  ' })), 'poll-invalid');
  assert.equal(normalizePollInput(fields({ question: 'x'.repeat(201) })), 'poll-invalid');
  assert.equal(normalizePollInput(fields({ options: ['Pizza'] })), 'poll-options');
  assert.equal(normalizePollInput(fields({ options: ['Pizza', ''] })), 'poll-options');
  assert.equal(normalizePollInput(fields({ options: Array.from({ length: 9 }, (_, index) => `Antwort ${index}`) })), 'poll-options');
  assert.ok(typeof normalizePollInput(fields({ options: Array.from({ length: 8 }, (_, index) => `Antwort ${index}`) })) === 'object');
  assert.equal(normalizePollInput(fields({ options: ['Pizza', 'y'.repeat(101)] })), 'poll-invalid');
  assert.equal(normalizePollInput(fields({ options: ['Pizza', ' pizza'] })), 'poll-duplicate');
  assert.equal(normalizePollInput(fields({ options: 'Pizza' as unknown as string[] })), 'poll-options');
});

test('The end is a wall clock in Berlin; anything else is invalid.', () => {
  const input = normalizePollInput(fields({ endsAt: '2026-12-20T18:30' }));
  assert.ok(typeof input === 'object');
  assert.equal(input.endsAt?.toISOString(), '2026-12-20T17:30:00.000Z');
  assert.equal(normalizePollInput(fields({ endsAt: 'bald' })), 'poll-invalid');
});

test('A new or changed end has to lie ahead; an end unchanged to the minute is no change.', () => {
  const past = new Date('2026-12-15T11:00:00Z');
  assert.equal(pollEndInPast(null, past, now), false);
  assert.equal(pollEndInPast(past, null, now), true);
  assert.equal(pollEndInPast(new Date('2026-12-15T13:00:00Z'), null, now), false);
  // Closed to the second, shown to the minute.
  assert.equal(pollEndInPast(new Date('2026-12-15T11:00:00Z'), new Date('2026-12-15T11:00:42Z'), now), false);
  assert.equal(pollEndInPast(new Date('2026-12-15T10:00:00Z'), new Date('2026-12-15T11:00:42Z'), now), true);
  assert.equal(isPollEnded(past, now), true);
  assert.equal(isPollEnded(null, now), false);
});

test('Question, answers in order and the way of choosing make up the fixed content.', () => {
  const base = { question: 'Q', options: ['a', 'b'], multiple: false };
  assert.equal(samePollContent(base, { ...base, options: ['a', 'b'] }), true);
  assert.equal(samePollContent(base, { ...base, options: ['b', 'a'] }), false);
  assert.equal(samePollContent(base, { ...base, options: ['a', 'b', 'c'] }), false);
  assert.equal(samePollContent(base, { ...base, multiple: true }), false);
  assert.equal(samePollContent(base, { ...base, question: 'R' }), false);
});

test('A vote chooses known answers once each: exactly one unless several are allowed, never none.', () => {
  const answers = ['1', '2', '3'];
  assert.deepEqual(normalizeVote(['2'], answers, false), ['2']);
  assert.equal(normalizeVote(['1', '2'], answers, false), 'vote-invalid');
  assert.equal(normalizeVote([], answers, false), 'vote-invalid');
  assert.deepEqual(normalizeVote(['1', '3'], answers, true), ['1', '3']);
  assert.deepEqual(normalizeVote(['1', '1'], answers, true), ['1']);
  assert.equal(normalizeVote([], answers, true), 'vote-invalid');
  assert.equal(normalizeVote(['9'], answers, true), 'vote-invalid');
  assert.equal(normalizeVote([1, null], answers, true), 'vote-invalid');
});

test('The result shows after the own vote or at the end, and shares are whole percents of the voters.', () => {
  assert.equal(showsResult(false, false), false);
  assert.equal(showsResult(false, true), true);
  assert.equal(showsResult(true, false), true);
  assert.equal(percentOfVoters(1, 3), 33);
  assert.equal(percentOfVoters(2, 3), 67);
  assert.equal(percentOfVoters(0, 0), 0);
  // Several answers allowed: every voter may be behind several answers, so the shares exceed 100 together.
  assert.equal(percentOfVoters(3, 3) + percentOfVoters(2, 3), 167);
});
