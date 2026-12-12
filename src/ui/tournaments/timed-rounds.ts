import { timedRoundKeys } from '@/domain/tournament-groups';
import type { TournamentDetail } from '@/domain/tournaments';

// The rounds that can have a time: before the start those the maximum allows.
export const timedRounds = (tournament: TournamentDetail) => timedRoundKeys(
  tournament, tournament.startedAt ? tournament.entryCount : tournament.maxParticipants ?? 0,
);
