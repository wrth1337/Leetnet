// The projector view (/screen): who may open it and which slides it turns through. It only ever shows what
// everyone may see; the server picks the content, these rules only arrange it.
import type { PageImageInfo } from './page-images';
import { isEntityId } from './entity-id';
import type { FeatureKey } from './features';
import type { ScreenTournament } from './screen-tournaments';
import { canPerformGlobalAction } from './permissions';

const screenViewAction = 'screen.view';
export const screenPath = '/screen';
export const screenAnnouncementLimit = 3;
export const screenExcerptLength = 400;
export const screenPollLimit = 3;
export const screenResultLimit = 5;
export const minimumScreenSlideSeconds = 5;
export const maximumScreenSlideSeconds = 300;
// Running items listed by name; further ones are only counted, so that the next item stays in the picture.
export const screenRunningLimit = 3;
// What is running changes with the clock, without any event.
export const screenReloadSeconds = 30;

export function canViewScreen(account: Parameters<typeof canPerformGlobalAction>[0]): boolean {
  return canPerformGlobalAction(account, screenViewAction);
}

// What an admin can take off the projector view: the kinds of slides and the bar of totals.
export const screenParts = ['programme', 'announcements', 'polls', 'tournaments', 'results', 'figures', 'bar'] as const;
export type ScreenPart = typeof screenParts[number];

export type ScreenSettings = { hidden: ScreenPart[]; seconds: number; pageIds: string[] };

// What the form sends: the parts that are switched on, the duration and the chosen pages.
export type ScreenSettingsInput = { shown: readonly ScreenPart[]; seconds: unknown; pageIds: readonly unknown[] };

export function parseScreenSettings({ shown, seconds, pageIds }: ScreenSettingsInput): ScreenSettings | null {
  if (typeof seconds !== 'string' || !/^\d{1,3}$/.test(seconds) ) return null;
  const duration = Number(seconds);
  if (duration < minimumScreenSlideSeconds || duration > maximumScreenSlideSeconds) return null;
  if (!pageIds.every((id): id is string => typeof id === 'string' && isEntityId(id))) return null;
  return { hidden: screenParts.filter((part) => !shown.includes(part)), seconds: duration, pageIds: [...new Set(pageIds)] };
}

// The settings as the form holds them.
export type ScreenDraft = { hidden: ScreenPart[]; seconds: string; pageIds: string[] };

// "Save my version anyway": every switch and page the own input did not touch follows the newer version.
export function rebaseScreenSettings(mine: ScreenDraft, base: ScreenDraft, theirs: ScreenDraft): ScreenDraft {
  const rebased = <Item>(item: Item, own: readonly Item[], loaded: readonly Item[], newer: readonly Item[]) =>
    (own.includes(item) !== loaded.includes(item) ? own : newer).includes(item);
  return {
    hidden: screenParts.filter((part) => rebased(part, mine.hidden, base.hidden, theirs.hidden)),
    seconds: mine.seconds !== base.seconds ? mine.seconds : theirs.seconds,
    pageIds: [...new Set([...theirs.pageIds, ...mine.pageIds])]
      .filter((id) => rebased(id, mine.pageIds, base.pageIds, theirs.pageIds)),
  };
}

type ScreenProgramme = {
  now: { titles: string[]; more: number; detail: string } | null;
  next: { time: string; startsIn: string; title: string; location: string | null } | null;
};

export type ScreenAnnouncement = { id: string; title: string; excerpt: string; authorName: string; publishedAge: string };

// An open poll without any interim result: how many took part, never how they voted.
export type ScreenPoll = { id: string; question: string; options: string[]; voters: number; endsLabel: string | null };

// A result of any tournament as it was last entered: the pairing and its score.
export type ScreenResult = {
  id: string; tournament: string; home: string; away: string; homeScore: number; awayScore: number; age: string;
};

// What the database counts; `screenFigures` decides what of it is shown.
export type ScreenCounts = { messages: number; participants: number; files: { count: number; bytes: number } };

// The totals of the slide "LAN in numbers" and of the bar below. Null while the area is switched off.
export type ScreenFigures = {
  online: number | null;
  messages: number | null;
  participants: number;
  files: ScreenCounts['files'] | null;
};

export function screenFigures(counts: ScreenCounts, online: number, enabled: ReadonlySet<FeatureKey>): ScreenFigures {
  return {
    online: enabled.has('presence') ? online : null,
    messages: enabled.has('chat') ? counts.messages : null,
    participants: counts.participants,
    files: enabled.has('files') ? counts.files : null,
  };
}

export type ScreenData = {
  // The clock of the server, and how long one slide stays.
  serverTime: string;
  slideSeconds: number;
  // Null while the programme is switched off.
  programme: ScreenProgramme | null;
  announcements: ScreenAnnouncement[];
  polls: ScreenPoll[];
  tournaments: ScreenTournament[];
  results: ScreenResult[];
  // Null while neither their slide nor the bar is shown.
  figures: ScreenFigures | null;
  figuresSlide: boolean;
  bar: boolean;
  // The pages chosen for slides of their own, as far as everyone may read them.
  pages: { id: string; title: string; body: string; images: PageImageInfo[] }[];
};

export type ScreenSlide =
  | ({ key: 'programme'; kind: 'programme' } & ScreenProgramme)
  | { key: string; kind: 'announcement'; announcement: ScreenAnnouncement }
  | { key: string; kind: 'poll'; poll: ScreenPoll }
  | { key: string; kind: 'tournament'; tournament: ScreenTournament }
  | { key: 'results'; kind: 'results'; results: ScreenResult[] }
  | { key: 'figures'; kind: 'figures'; figures: ScreenFigures }
  | { key: string; kind: 'page'; page: ScreenData['pages'][number] };

// The programme first, then the announcements, the open polls, the running tournaments, the latest results, the totals
// and the chosen pages. A programme with nothing running and nothing ahead has no slide, and neither have results before
// the first one is entered. What an admin has hidden arrives empty.
export function screenSlides(
  { programme, announcements, polls, tournaments, results, figures, figuresSlide, pages }: Pick<ScreenData,
    'programme' | 'announcements' | 'polls' | 'tournaments' | 'results' | 'figures' | 'figuresSlide' | 'pages'>,
): ScreenSlide[] {
  const slides: ScreenSlide[] = [];
  if (programme && (programme.now || programme.next)) slides.push({ key: 'programme', kind: 'programme', ...programme });
  for (const announcement of announcements) {
    slides.push({ key: `announcement-${announcement.id}`, kind: 'announcement', announcement });
  }
  for (const poll of polls) slides.push({ key: `poll-${poll.id}`, kind: 'poll', poll });
  for (const tournament of tournaments) {
    slides.push({ key: `tournament-${tournament.id}`, kind: 'tournament', tournament });
  }
  if (results.length > 0) slides.push({ key: 'results', kind: 'results', results });
  if (figures && figuresSlide) slides.push({ key: 'figures', kind: 'figures', figures });
  for (const page of pages) slides.push({ key: `page-${page.id}`, kind: 'page', page });
  return slides;
}

// The slide after the current one, back to the first after the last or when the current one is gone.
export function nextSlideKey(keys: readonly string[], current: string | null): string | null {
  return keys[(keys.indexOf(current ?? '') + 1) % keys.length] ?? null;
}
