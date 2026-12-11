export const time = {
  today: 'Heute',
  yesterday: 'Gestern',
  justNow: 'gerade eben',
  minutesAgo: (minutes: number) => `vor ${minutes} Min.`,
  hoursAgo: (hours: number) => `vor ${hours} Std.`,
  daysAgo: { one: (days: number) => `vor ${days} Tag`, other: (days: number) => `vor ${days} Tagen` },
  seconds: (seconds: number) => `${seconds} s`,
  minutes: (minutes: number) => `${minutes} Min.`,
  hours: (hours: number) => `${hours} Std.`,
  // Two units of a duration side by side: "4 Min. 3 s".
  both: (larger: string, smaller: string) => `${larger} ${smaller}`,
  remaining: (duration: string) => `noch ${duration}`,
};
