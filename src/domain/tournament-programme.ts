// What the programme shows of the tournaments: each with its start, and every further round that has a time. These
// items are formed whenever the programme is read, so they never differ from the tournament.
import type { Texts } from './i18n/texts';
import type { ScheduleDay, ScheduleItem, ScheduleState } from './schedule';
import { timedRoundKeys, type Mode } from './tournament-groups';
import { roundKeyLabel, type RoundKey } from './tournament-knockout';

export type ProgrammeTournament = Mode & {
  id: string;
  title: string;
  startsAt: string;
  location: string | null;
  maxParticipants: number | null;
  entryCount: number;
  startedAt: string | null;
  cancelledAt: string | null;
  finished: boolean;
  roundTimes: Partial<Record<RoundKey, string>>;
};

// A cancelled tournament is not in the programme.
export function tournamentScheduleItems(tournaments: readonly ProgrammeTournament[], texts: Texts['tournaments']): ScheduleItem[] {
  return tournaments.filter((tournament) => !tournament.cancelledAt).flatMap((tournament) => {
    const item = (id: string, round: string | null, startsAt: string): ScheduleItem => ({
      id, title: round ? `${tournament.title} · ${round}` : tournament.title, startsAt, endsAt: null,
      location: tournament.location, description: '',
      tournament: { id: tournament.id, title: tournament.title, round, finished: tournament.finished },
    });
    // A time of a round that this tournament does not have is left out. Before the start every round that the maximum
    // allows can happen.
    const keys = timedRoundKeys(tournament, tournament.startedAt ? tournament.entryCount : tournament.maxParticipants ?? 0);
    return [
      item(`tournament-${tournament.id}`, null, tournament.startsAt),
      ...keys.flatMap((key) => {
        const time = tournament.roundTimes[key];
        return time ? [item(`tournament-${tournament.id}-${key}`, roundKeyLabel(key, texts), time)] : [];
      }),
    ];
  });
}

export type DayTournament = {
  id: string;
  title: string;
  location: string | null;
  state: ScheduleState;
  times: { id: string; startsAt: string; label: string; state: ScheduleState }[];
};

// The tournament items of one day, bundled per tournament in the order of their first time. A tournament is running
// while one of these times is, and past once all of them are.
export function tournamentsOfDay(items: ScheduleDay['items'], texts: Texts['tournaments']): DayTournament[] {
  const tournaments = new Map<string, DayTournament>();
  for (const { id, startsAt, location, state, tournament } of items) {
    if (!tournament) continue;
    let entry = tournaments.get(tournament.id);
    if (!entry) {
      entry = { id: tournament.id, title: tournament.title, location, state, times: [] };
      tournaments.set(tournament.id, entry);
    }
    entry.times.push({ id, startsAt, label: tournament.round ?? texts.labels.start, state });
  }
  return [...tournaments.values()].map((entry) => {
    const states = entry.times.map((time) => time.state);
    const state = states.includes('running') ? 'running' : states.includes('upcoming') ? 'upcoming' : 'past';
    return { ...entry, state };
  });
}
