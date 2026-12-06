// Every time the app shows is formatted here, one function per purpose, always in the time zone of the event.
const inBerlin = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('de-DE', { ...options, timeZone: 'Europe/Berlin' });

// Format on the server and pass the text on: browsers and Node may spell the same format differently.
const exact = inBerlin({ dateStyle: 'long', timeStyle: 'short' });
const longDay = inBerlin({ dateStyle: 'long' });
const day = inBerlin({ dateStyle: 'medium' });
const tableTime = inBerlin({ dateStyle: 'medium', timeStyle: 'short' });

// A moment in full: when an announcement was published, and in tooltips.
export const formatExactTime = (time: Date) => exact.format(time);
// A date within a sentence.
export const formatLongDay = (time: Date) => longDay.format(time);
// A date in a list entry.
export const formatDay = (time: Date) => day.format(time);
// A moment in an admin table.
export const formatTableTime = (time: Date) => tableTime.format(time);

// How long ago a comment was written, for the last week; null for anything older, which is shown as a date.
export function formatRelativeTime(then: number, now: number): string | null {
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 1) return 'gerade eben';
  if (minutes < 60) return `vor ${minutes} Min.`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  const days = Math.floor(hours / 24);
  if (days >= 7) return null;
  return days === 1 ? 'vor 1 Tag' : `vor ${days} Tagen`;
}

// The chat formats in the browser, because messages arrive live; the fixed time zone keeps the result the same.
const clock = inBerlin({ hour: '2-digit', minute: '2-digit' });
const calendarDay = inBerlin({ year: 'numeric', month: '2-digit', day: '2-digit' });
const fullDay = inBerlin({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export const formatClock = (time: Date) => clock.format(time);
export const formatCalendarDay = (time: Date) => calendarDay.format(time);

export function formatDayHeading(time: Date, now: Date): string {
  const day = formatCalendarDay(time);
  if (day === formatCalendarDay(now)) return 'Heute';
  // Yesterday in Berlin: step back from noon, so a change to or from summer time does not skip a day.
  const [date, month, year] = formatCalendarDay(now).split('.').map(Number);
  if (day === formatCalendarDay(new Date(Date.UTC(year!, month! - 1, date! - 1, 12)))) return 'Gestern';
  return fullDay.format(time);
}

// The time of the last message in the chat list. Built from the parts, so server and browser spell it the same.
export function formatChatListTime(time: Date, now: Date): string {
  const heading = formatDayHeading(time, now);
  if (heading === 'Heute') return formatClock(time);
  if (heading === 'Gestern') return heading;
  const [date, month, year] = formatCalendarDay(time).split('.');
  return year === formatCalendarDay(now).split('.')[2] ? `${date}.${month}.` : `${date}.${month}.${year!.slice(2)}`;
}

// How long something has been running: "42 s", "4 Min. 3 s", "1 Std. 5 Min.".
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.floor(totalSeconds);
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} Min. ${seconds % 60} s`;
  return `${Math.floor(seconds / 3600)} Std. ${Math.floor(seconds / 60) % 60} Min.`;
}
