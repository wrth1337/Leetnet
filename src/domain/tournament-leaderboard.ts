// The rules of leaderboards: values, order, and what can be done with an attempt. Free of clock and database.
import { localeOf, type Language } from './i18n/languages';
import type { Texts } from './i18n/texts';
import type { TournamentState } from './tournaments';

export const scorings = [{ key: 'points' }, { key: 'time' }] as const;
export type Scoring = (typeof scorings)[number]['key'];
export const scoringOf = (key: unknown) => scorings.find((scoring) => scoring.key === key);

export const maximumPoints = 999_999;
// 999:59,99 in hundredths of a second.
export const maximumTime = 999 * 6000 + 5999;
export const maximumAttemptLimit = 10;

// Points are a whole number; a time is written "m:ss,hh" (or "m:ss.hh") and kept in hundredths of a second. Null if it is neither.
export function parseAttempt(scoring: Scoring, value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (scoring === 'points') return /^\d{1,6}$/.test(text) ? Number(text) : null;
  const parts = /^(\d{1,3}):([0-5]\d)[,.](\d{2})$/.exec(text);
  if (!parts) return null;
  const time = Number(parts[1]) * 6000 + Number(parts[2]) * 100 + Number(parts[3]);
  return time > 0 ? time : null;
}

const two = (value: number) => String(value).padStart(2, '0');

export function formatAttempt(scoring: Scoring, value: number, language: Language): string {
  if (scoring === 'points') return value.toLocaleString(localeOf(language));
  const separator = language === 'en' ? '.' : ',';
  return `${Math.floor(value / 6000)}:${two(Math.floor(value / 100) % 60)}${separator}${two(value % 100)}`;
}

const attemptStatusTones = { open: 'warning', accepted: 'success', rejected: 'danger' } as const;
export type AttemptStatus = keyof typeof attemptStatusTones;
export const attemptStatusLabel = (status: AttemptStatus, texts: Texts['tournaments']) =>
  ({ text: texts.labels.attemptStatuses[status], tone: attemptStatusTones[status] });

export type Attempt = {
  id: string;
  entryId: string;
  value: number;
  status: AttemptStatus;
  reportedAt: string;
  reporter: { id: string; nickname: string };
  decidedAt: string | null;
  decidedBy: { id: string; nickname: string } | null;
};

type Counted = Pick<Attempt, 'entryId' | 'status'>;

// Open and valid attempts count towards the limit, rejected ones do not.
export const usedAttempts = (attempts: readonly Counted[], entryId: string) =>
  attempts.filter((attempt) => attempt.entryId === entryId && attempt.status !== 'rejected').length;

export type Rank = {
  entryId: string;
  // Null without a valid attempt.
  place: number | null;
  attempts: number;
  best: number | null;
};

type Ranked = Pick<Attempt, 'id' | 'entryId' | 'status' | 'value' | 'reportedAt'>;

// The best valid attempt counts; of two equal ones the one reported earlier is ahead, so no place is shared. Entries
// without a valid attempt follow in the order they were given.
export function ranking(scoring: Scoring, entryIds: readonly string[], attempts: readonly Ranked[]): Rank[] {
  const better = (a: Ranked, b: Ranked) => (scoring === 'points' ? b.value - a.value : a.value - b.value)
    || Date.parse(a.reportedAt) - Date.parse(b.reportedAt) || Number(a.id) - Number(b.id);
  const valid = attempts.filter((attempt) => attempt.status === 'accepted').sort(better);
  const placed = [...new Set(valid.map((attempt) => attempt.entryId))].filter((id) => entryIds.includes(id));
  return [...placed, ...entryIds.filter((id) => !placed.includes(id))].map((entryId, index) => ({
    entryId,
    place: index < placed.length ? index + 1 : null,
    attempts: usedAttempts(attempts, entryId),
    best: valid.find((attempt) => attempt.entryId === entryId)?.value ?? null,
  }));
}

type CourseProblem = 'cancelled' | 'finished' | 'not-running';

// Attempts are reported and decided only while the leaderboard runs: from its start until a leader closes it.
export function leaderboardProblem(state: TournamentState): CourseProblem | null {
  if (state === 'cancelled' || state === 'finished') return state;
  return state === 'running' ? null : 'not-running';
}

export function attemptProblem(
  state: TournamentState, used: number, limit: number | null,
): CourseProblem | 'attempt-limit' | null {
  return leaderboardProblem(state) ?? (limit !== null && used >= limit ? 'attempt-limit' : null);
}

// An open attempt is accepted or rejected; a valid one can still be rejected, which corrects a mistake.
export function decisionProblem(
  state: TournamentState, status: AttemptStatus, decision: 'accepted' | 'rejected',
): CourseProblem | 'attempt-decided' | null {
  return leaderboardProblem(state)
    ?? (status === 'open' || (status === 'accepted' && decision === 'rejected') ? null : 'attempt-decided');
}

export function closeProblem(
  state: TournamentState, attempts: readonly Counted[],
): CourseProblem | 'attempts-open' | null {
  return leaderboardProblem(state) ?? (attempts.some((attempt) => attempt.status === 'open') ? 'attempts-open' : null);
}

export function reopenProblem(state: TournamentState): 'cancelled' | 'not-closed' | null {
  if (state === 'cancelled') return 'cancelled';
  return state === 'finished' ? null : 'not-closed';
}
