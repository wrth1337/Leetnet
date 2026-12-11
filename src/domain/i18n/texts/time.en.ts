import type { time as source } from './time.de';

export const time: typeof source = {
  today: 'Today',
  yesterday: 'Yesterday',
  justNow: 'just now',
  minutesAgo: (minutes) => `${minutes} min ago`,
  hoursAgo: (hours) => `${hours} hr ago`,
  daysAgo: { one: (days) => `${days} day ago`, other: (days) => `${days} days ago` },
  seconds: (seconds) => `${seconds} s`,
  minutes: (minutes) => `${minutes} min`,
  hours: (hours) => `${hours} hr`,
  both: (larger, smaller) => `${larger} ${smaller}`,
  remaining: (duration) => `${duration} left`,
};
