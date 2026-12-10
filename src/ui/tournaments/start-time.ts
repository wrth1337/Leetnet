import type { Language } from '@/domain/i18n/languages';
import { formatScheduleTimeFrom } from '@/domain/schedule';

// "18:30" today, otherwise with the weekday: "Sa. 18:30".
export const startTime = (language: Language, startsAt: string, now: number) =>
  formatScheduleTimeFrom(language, new Date(startsAt), null, new Date(now));
