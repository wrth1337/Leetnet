import { freeInvitationSlots, type TeamRules } from '@/domain/tournament-teams';
import type { TournamentDetail, TournamentTeam } from '@/domain/tournaments';

// Only used in team tournaments, which always have both numbers.
export const rulesOf = ({ teamSize, substitutes }: TournamentDetail): TeamRules =>
  ({ teamSize: teamSize!, substitutes: substitutes! });

export const freeSlots = (tournament: TournamentDetail, team: TournamentTeam) =>
  freeInvitationSlots(rulesOf(tournament), team.members.length, team.invited.length);
