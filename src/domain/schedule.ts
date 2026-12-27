import { canPerformGlobalAction } from './permissions';
import { characterCount, cleanText } from './text';
import type { Language } from './i18n/languages';
import { calendarDayKey, formatClock, formatProgrammeDay, formatShortWeekday } from './time-format';
import { eventTimeZone } from './time-zone';

export const manageScheduleAction = 'schedule.manage';

export function canManageSchedule(account: Parameters<typeof canPerformGlobalAction>[0]): boolean {
  return canPerformGlobalAction(account, manageScheduleAction);
}

export const maximumScheduleTitleLength = 120;
export const maximumScheduleLocationLength = 80;
export const maximumScheduleDescriptionLength = 2_000;

// An item without an end runs until the next one starts, but never longer than this.
const longestOpenEndedItem = 4 * 60 * 60 * 1000;

export type ScheduleItem = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string | null;
  location: string | null;
  description: string;
  // Of a stored item, see domain/edit-version.
  version?: number;
  // Set for the items formed from a tournament, see domain/tournament-programme. They are not stored and cannot be
  // edited in the programme.
  // `title` is that of the tournament, `round` the name of the round, null for its start.
  tournament?: { id: string; title: string; round: string | null; finished: boolean };
};

// What the programme view receives: the items and the clock of the server, which decides what is running.
export type Schedule = { now: string; canManage: boolean; items: ScheduleItem[] };

export type ScheduleInput = {
  title: string;
  startsAt: Date;
  endsAt: Date | null;
  location: string | null;
  description: string;
};

export type ScheduleInputProblem = 'title' | 'start' | 'end' | 'end-before-start' | 'location' | 'description';

const wallClocks = new Map<string, Intl.DateTimeFormat>();

function wallClockParts(time: Date): Intl.DateTimeFormatPart[] {
  const timeZone = eventTimeZone();
  let formatter = wallClocks.get(timeZone);
  if (!formatter) wallClocks.set(timeZone, formatter = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }));
  return formatter.formatToParts(time);
}

// The wall clock of the event as a datetime-local field spells it: "2026-12-11T18:30".
export function toLocalInput(time: Date): string {
  const part = Object.fromEntries(wallClockParts(time).map(({ type, value }) => [type, value]));
  return `${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}`;
}

// A datetime-local value is the wall clock of the event, whatever the time zone of the browser. Null for anything
// else, including dates that do not exist and the hour skipped by the change to summer time.
export function parseLocalTime(value: unknown): Date | null {
  if (typeof value !== 'string' || !/^2\d{3}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return null;
  const asUtc = Date.parse(`${value}:00Z`);
  if (Number.isNaN(asUtc)) return null;
  const offset = (instant: number) => Date.parse(`${toLocalInput(new Date(instant))}:00Z`) - instant;
  const time = new Date(asUtc - offset(asUtc - offset(asUtc)));
  return toLocalInput(time) === value ? time : null;
}

const optionalText = (value: unknown) => (typeof value === 'string' ? cleanText(value) : '');
const fits = (text: string, maximum: number) => characterCount(text) <= maximum && !text.includes('\0');

export function normalizeScheduleInput(fields: {
  title: unknown; startsAt: unknown; endsAt: unknown; location: unknown; description: unknown;
}): ScheduleInput | { problem: ScheduleInputProblem } {
  const title = optionalText(fields.title);
  if (!title || !fits(title, maximumScheduleTitleLength)) return { problem: 'title' };
  const startsAt = parseLocalTime(fields.startsAt);
  if (!startsAt) return { problem: 'start' };
  const endText = optionalText(fields.endsAt);
  const endsAt = endText ? parseLocalTime(endText) : null;
  if (endText && !endsAt) return { problem: 'end' };
  if (endsAt && endsAt < startsAt) return { problem: 'end-before-start' };
  const location = optionalText(fields.location);
  if (!fits(location, maximumScheduleLocationLength)) return { problem: 'location' };
  const description = optionalText(fields.description);
  if (!fits(description, maximumScheduleDescriptionLength)) return { problem: 'description' };
  return { title, startsAt, endsAt, location: location || null, description };
}

export type ScheduleState = 'past' | 'running' | 'upcoming';

function scheduleState(startsAt: number, endsAt: number, now: number): ScheduleState {
  if (now < startsAt) return 'upcoming';
  return now < endsAt ? 'running' : 'past';
}

export const inScheduleOrder = (items: readonly ScheduleItem[]): ScheduleItem[] =>
  [...items].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));

// When an item is over: at its end, or else when something later starts, at the latest after the longest duration.
// A tournament only ends items of its own and is only ended by them; the programme of the organisers likewise.
function effectiveEnd(item: ScheduleItem, items: readonly ScheduleItem[]): number {
  if (item.endsAt) return Date.parse(item.endsAt);
  const start = Date.parse(item.startsAt);
  return items.reduce((end, other) => {
    if (other.tournament?.id !== item.tournament?.id) return end;
    const otherStart = Date.parse(other.startsAt);
    return otherStart > start ? Math.min(end, otherStart) : end;
  }, start + longestOpenEndedItem);
}

// "18:30", "18:30–20:00", and "22:00 – Sat 02:00" for an item that ends on another day.
export function formatScheduleTime(language: Language, startsAt: Date, endsAt: Date | null): string {
  const clock = (time: Date) => formatClock(language, time);
  if (!endsAt) return clock(startsAt);
  if (calendarDayKey(startsAt) === calendarDayKey(endsAt)) return `${clock(startsAt)}–${clock(endsAt)}`;
  return `${clock(startsAt)} – ${formatShortWeekday(language, endsAt)} ${clock(endsAt)}`;
}

export type ScheduleDay = {
  key: string;
  heading: string;
  items: (ScheduleItem & { state: ScheduleState })[];
};

// The items, already in the order of their start, under the day on which they start. An item that runs past
// midnight stays under that day.
// Each item with whether it is over, running or still ahead.
function withStates(items: readonly ScheduleItem[], now: number): ScheduleDay['items'] {
  return items.map((item) => ({
    ...item,
    // Everything of a finished tournament is over, also a round that was announced for later.
    state: item.tournament?.finished ? 'past' : scheduleState(Date.parse(item.startsAt), effectiveEnd(item, items), now),
  }));
}

export function groupScheduleByDay(language: Language, items: readonly ScheduleItem[], now: number): ScheduleDay[] {
  const days: ScheduleDay[] = [];
  for (const item of withStates(items, now)) {
    const start = new Date(item.startsAt);
    const key = calendarDayKey(start);
    let day = days.at(-1);
    if (day?.key !== key) {
      day = { key, heading: formatProgrammeDay(language, start), items: [] };
      days.push(day);
    }
    day.items.push(item);
  }
  return days;
}

// What the home page shows of the programme: what is running, the next item, and everything of today that is not
// over yet. "Today" is the day of the event's clock; an item that is still running counts even if it began earlier.
export function homeProgramme(items: readonly ScheduleItem[], now: number) {
  const open = withStates(items, now).filter(({ state }) => state !== 'past');
  const today = calendarDayKey(new Date(now));
  return {
    running: open.filter(({ state }) => state === 'running'),
    next: open.find(({ state }) => state === 'upcoming') ?? null,
    today: open.filter((item) => item.state === 'running' || calendarDayKey(new Date(item.startsAt)) === today),
  };
}

const day = 24 * 60 * 60 * 1000;

// "bis 17:00" on the home page; the weekday only where the clock alone would be ambiguous.
export function formatScheduleEnd(language: Language, startsAt: Date, endsAt: Date): string {
  const clock = formatClock(language, endsAt);
  return endsAt.getTime() - startsAt.getTime() < day ? clock : `${formatShortWeekday(language, endsAt)} ${clock}`;
}

// The time of an item outside its day heading: with the weekday unless it starts today.
export function formatScheduleTimeFrom(language: Language, startsAt: Date, endsAt: Date | null, now: Date): string {
  const time = formatScheduleTime(language, startsAt, endsAt);
  return calendarDayKey(startsAt) === calendarDayKey(now) ? time : `${formatShortWeekday(language, startsAt)} ${time}`;
}
