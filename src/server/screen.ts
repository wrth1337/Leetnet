// What the projector shows. Only content that everyone may see: the programme is, and of the announcements
// and their polls only those addressed to no group, whoever is signed in.
import 'server-only';
import type { Language } from '@/domain/i18n/languages';
import {
  canViewScreen, screenAnnouncementLimit, screenFigures, screenPollLimit, screenResultLimit, screenRunningLimit,
  type ScreenData, type ScreenPart,
} from '@/domain/screen';
import { listScreenAnnouncements } from './announcements';
import { readEnabledFeatures } from './features';
import { listScreenPolls } from './polls';
import { presence } from './realtime/presence';
import { readScreenSetup } from './screen-settings';
import { loadHomeSchedule } from './schedule';
import { readScreenCounts } from './screen-stats';
import { listScreenResults, listScreenTournaments } from './screen-tournaments';

export async function readScreen(
  account: Parameters<typeof canViewScreen>[0], language: Language,
): Promise<ScreenData | 'forbidden'> {
  if (!canViewScreen(account)) return 'forbidden';
  const [enabled, setup] = await Promise.all([readEnabledFeatures(), readScreenSetup()]);
  const now = new Date();
  const shows = (part: ScreenPart) => !setup.hidden.includes(part);
  const totals = shows('figures') || shows('bar');
  const [programme, announcements, polls, tournaments, results, counts] = await Promise.all([
    shows('programme') && enabled.has('schedule') ? loadHomeSchedule(language, now) : null,
    shows('announcements') && enabled.has('announcements') ? listScreenAnnouncements(language, screenAnnouncementLimit) : [],
    shows('polls') && enabled.has('polls') && enabled.has('announcements') ? listScreenPolls(language, screenPollLimit) : [],
    shows('tournaments') && enabled.has('tournaments') ? listScreenTournaments(language, now) : [],
    shows('results') && enabled.has('tournaments') ? listScreenResults(language, now, screenResultLimit) : [],
    totals ? readScreenCounts() : null,
  ]);
  const running = programme?.today.filter((item) => item.running).map((item) => item.title) ?? [];
  return {
    serverTime: now.toISOString(),
    slideSeconds: setup.seconds,
    programme: programme && {
      now: programme.now && {
        titles: running.slice(0, screenRunningLimit), more: Math.max(0, running.length - screenRunningLimit),
        detail: programme.now.detail,
      },
      next: programme.next && {
        time: programme.next.time, startsIn: programme.next.startsIn, title: programme.next.title,
        location: programme.next.location,
      },
    },
    announcements,
    polls,
    tournaments,
    results,
    figures: counts && screenFigures(counts, presence().online().length, enabled),
    figuresSlide: shows('figures'),
    bar: shows('bar'),
    pages: enabled.has('pages') ? setup.pages : [],
  };
}
