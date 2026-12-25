import assert from 'node:assert/strict';
import { test } from 'node:test';
import { enabledFeatures } from '../../src/domain/features';
import { canViewScreen, nextSlideKey, parseScreenSettings, screenFigures, screenSlides, type ScreenAnnouncement, type ScreenData } from '../../src/domain/screen';

const announcement = (id: string): ScreenAnnouncement => ({ id, title: id, excerpt: '', authorName: 'Orga', publishedAge: '' });
const next = { time: '18:00', startsIn: 'in 5 Min.', title: 'Essen', location: null };

test('The projector view needs its right; admins hold it.', () => {
  const group = (grantedActions: string[], isAdminGroup = false) => ({ groups: [{ isAdminGroup, grantedActions }] });
  assert.equal(canViewScreen(group(['screen.view'])), true);
  assert.equal(canViewScreen(group(['schedule.manage'])), false);
  assert.equal(canViewScreen(group([], true)), true);
  assert.equal(canViewScreen(null), false);
});

const counts = { messages: 0, participants: 12, files: { count: 3, bytes: 4_000 } };
const figures = screenFigures(counts, 5, enabledFeatures([]));

test('The totals of a switched-off area are left out; a zero stays.', () => {
  assert.deepEqual(figures, { online: 5, messages: 0, participants: 12, files: { count: 3, bytes: 4_000 } });
  assert.deepEqual(screenFigures(counts, 5, enabledFeatures(['chat', 'files', 'presence'])),
    { online: null, messages: null, participants: 12, files: null });
});

test('The programme comes first, one slide per announcement and open poll, then the totals, and nothing for an empty programme.', () => {
  const keys = (input: Omit<Parameters<typeof screenSlides>[0], 'figures' | 'figuresSlide' | 'pages' | 'polls' | 'tournaments' | 'results'>,
    polls: ScreenData['polls'] = [], tournaments: ScreenData['tournaments'] = [], results: ScreenData['results'] = []) =>
    screenSlides({ ...input, polls, tournaments, results, figures, figuresSlide: true, pages: [] }).map(({ key }) => key);
  const announcements = [announcement('2'), announcement('1')];
  assert.deepEqual(keys({ programme: { now: null, next }, announcements }), ['programme', 'announcement-2', 'announcement-1', 'figures']);
  assert.deepEqual(keys({ programme: { now: null, next: null }, announcements }), ['announcement-2', 'announcement-1', 'figures']);
  assert.deepEqual(keys({ programme: null, announcements: [] }), ['figures']);
  const poll = { id: '3', question: 'Pizza?', options: ['Ja', 'Nein'], voters: 0, endsLabel: null };
  assert.deepEqual(keys({ programme: null, announcements }, [poll]), ['announcement-2', 'announcement-1', 'poll-3', 'figures']);
  const tournament = { id: '4', title: 'Cup', stage: 'Finale', board: { kind: 'round' as const, matches: [] } };
  assert.deepEqual(keys({ programme: null, announcements: [] }, [poll], [tournament]), ['poll-3', 'tournament-4', 'figures']);
  const result = { id: '5', tournament: 'Cup', home: 'Bea', away: 'Gast', homeScore: 2, awayScore: 0, age: '' };
  assert.deepEqual(keys({ programme: null, announcements: [] }, [], [tournament], [result]), ['tournament-4', 'results', 'figures']);
});

test('A hidden totals slide is left out, and the chosen pages come last.', () => {
  const rest = { programme: null, announcements: [], polls: [], tournaments: [], results: [], figures };
  const pages = [{ id: '8', title: 'Regeln', body: 'Fair', images: [] }, { id: '7', title: 'WLAN', body: 'Passwort', images: [] }];
  assert.deepEqual(screenSlides({ ...rest, figuresSlide: false, pages }).map(({ key }) => key), ['page-8', 'page-7']);
  assert.deepEqual(screenSlides({ ...rest, figuresSlide: true, pages }).map(({ key }) => key), ['figures', 'page-8', 'page-7']);
  assert.deepEqual(screenSlides({ ...rest, figures: null, figuresSlide: false, pages: [] }), []);
});

test('The settings keep what is switched off; a duration outside 5 to 300 seconds or an unusable page is rejected.', () => {
  const input = { shown: ['programme', 'bar'] as const, seconds: '20', pageIds: [] };
  assert.deepEqual(parseScreenSettings(input),
    { hidden: ['announcements', 'polls', 'tournaments', 'results', 'figures'], seconds: 20, pageIds: [] });
  assert.deepEqual(parseScreenSettings({ ...input, pageIds: ['7', '8', '7'] })?.pageIds, ['7', '8']);
  for (const seconds of ['4', '301', '', '1.5', null]) assert.equal(parseScreenSettings({ ...input, seconds }), null);
  assert.equal(parseScreenSettings({ ...input, pageIds: ['7', 'x'] }), null);
});

test('The slides turn around and start over when the current one is gone.', () => {
  assert.equal(nextSlideKey(['a', 'b'], 'a'), 'b');
  assert.equal(nextSlideKey(['a', 'b'], 'b'), 'a');
  assert.equal(nextSlideKey(['a', 'b'], 'gone'), 'a');
  assert.equal(nextSlideKey([], null), null);
});
