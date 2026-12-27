// Every time the app shows is formatted here, one function per purpose: in the language of the reader, but always
// in the time zone of the event (domain/time-zone).
import { localeOf, type Language } from './i18n/languages';
import { plural } from './i18n/plural';
import { textsFor } from './i18n/texts';
import { eventTimeZone } from './time-zone';

const formatters = new Map<string, Intl.DateTimeFormat>();

function format(language: Language, options: Intl.DateTimeFormatOptions, time: Date): string {
  const timeZone = eventTimeZone();
  const key = `${language}${timeZone}${JSON.stringify(options)}`;
  let formatter = formatters.get(key);
  if (!formatter) formatters.set(key, formatter = new Intl.DateTimeFormat(localeOf(language), { ...options, timeZone }));
  // Newer ICU data puts a narrow space before "PM"; browsers and Node must spell the same.
  return formatter.format(time).replace(/\u202f/g, ' ');
}

// A moment in full: when an announcement was published, and in tooltips.
export const formatExactTime = (language: Language, time: Date) => format(language, { dateStyle: 'long', timeStyle: 'short' }, time);
// A date within a sentence.
export const formatLongDay = (language: Language, time: Date) => format(language, { dateStyle: 'long' }, time);
// A date in a list entry.
export const formatDay = (language: Language, time: Date) => format(language, { dateStyle: 'medium' }, time);
// A moment in an admin table.
export const formatTableTime = (language: Language, time: Date) => format(language, { dateStyle: 'medium', timeStyle: 'short' }, time);

// How long ago a comment was written, for the last week; null for anything older, which is shown as a date.
export function formatRelativeTime(language: Language, then: number, now: number): string | null {
  const texts = textsFor(language).time;
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 1) return texts.justNow;
  if (minutes < 60) return texts.minutesAgo(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return texts.hoursAgo(hours);
  const days = Math.floor(hours / 24);
  if (days >= 7) return null;
  return plural(language, days, texts.daysAgo)(days);
}

// "18:30" / "6:30 PM". The chat formats in the browser, because messages arrive live.
export const formatClock = (language: Language, time: Date) =>
  format(language, { hour: language === 'de' ? '2-digit' : 'numeric', minute: '2-digit' }, time);
// A day of the programme: "Freitag, 11. Dezember" / "Friday, December 11".
export const formatProgrammeDay = (language: Language, time: Date) =>
  format(language, { weekday: 'long', day: 'numeric', month: 'long' }, time);
// "Fr." / "Fri" – where the programme names a second day next to a time.
export function formatShortWeekday(language: Language, time: Date): string {
  const weekday = format(language, { weekday: 'short' }, time);
  return language === 'de' ? `${weekday.replace(/\.$/, '')}.` : weekday;
}
// "11.12." / "12/11"
const formatDayAndMonth = (language: Language, time: Date) => {
  const digits = language === 'de' ? '2-digit' : 'numeric';
  return format(language, { day: digits, month: digits }, time);
};
// The clock of the server as the programme shows it to those who maintain it: "Fr., 11.12. 18:42" / "Fri, 12/11 6:42 PM".
export const formatServerTime = (language: Language, time: Date) =>
  `${formatShortWeekday(language, time)}, ${formatDayAndMonth(language, time)} ${formatClock(language, time)}`;

const dayParts = new Map<string, Intl.DateTimeFormat>();

// The day in the time zone of the event as "2026-12-11": for comparing and grouping, never shown.
export function calendarDayKey(time: Date): string {
  const timeZone = eventTimeZone();
  let formatter = dayParts.get(timeZone);
  if (!formatter) dayParts.set(timeZone, formatter = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }));
  const part = Object.fromEntries(formatter.formatToParts(time).map(({ type, value }) => [type, value]));
  return `${part.year}-${part.month}-${part.day}`;
}

function isYesterday(time: Date, now: Date): boolean {
  // Step back from noon, so a change to or from summer time does not skip a day.
  const [year, month, day] = calendarDayKey(now).split('-').map(Number);
  return calendarDayKey(time) === calendarDayKey(new Date(Date.UTC(year!, month! - 1, day! - 1, 12)));
}

export function formatDayHeading(language: Language, time: Date, now: Date): string {
  if (calendarDayKey(time) === calendarDayKey(now)) return textsFor(language).time.today;
  if (isYesterday(time, now)) return textsFor(language).time.yesterday;
  return format(language, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, time);
}

// Next to the sender of a chat message: "Heute, 15:37", older ones with their date.
export function formatMessageTime(language: Language, time: Date, now: Date): string {
  const day = calendarDayKey(time) === calendarDayKey(now) ? textsFor(language).time.today
    : isYesterday(time, now) ? textsFor(language).time.yesterday : formatDay(language, time);
  return `${day}, ${formatClock(language, time)}`;
}

// The time of the last message in the chat list.
export function formatChatListTime(language: Language, time: Date, now: Date): string {
  if (calendarDayKey(time) === calendarDayKey(now)) return formatClock(language, time);
  if (isYesterday(time, now)) return textsFor(language).time.yesterday;
  if (calendarDayKey(time).slice(0, 4) === calendarDayKey(now).slice(0, 4)) return formatDayAndMonth(language, time);
  const digits = language === 'de' ? '2-digit' : 'numeric';
  return format(language, { day: digits, month: digits, year: '2-digit' }, time);
}

// How long something has been running: "42 s", "4 min 3 s", "1 hr 5 min".
export function formatDuration(language: Language, totalSeconds: number): string {
  const texts = textsFor(language).time;
  const seconds = Math.floor(totalSeconds);
  if (seconds < 60) return texts.seconds(seconds);
  if (seconds < 3600) return texts.both(texts.minutes(Math.floor(seconds / 60)), texts.seconds(seconds % 60));
  return texts.both(texts.hours(Math.floor(seconds / 3600)), texts.minutes(Math.floor(seconds / 60) % 60));
}
