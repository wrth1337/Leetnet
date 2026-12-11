// The rules of teams in a tournament, free of clock and database. A team holds a place in the tournament only while
// it has enough players; further members are substitutes.
import type { Texts } from './i18n/texts';
import { hasStarted, isFull, type Occupancy, type TournamentState } from './tournaments';
import { characterCount, cleanText } from './text';

export const minimumTeamNameLength = 2;
export const maximumTeamNameLength = 30;

export type TeamRules = { teamSize: number; substitutes: number };

export const teamCapacity = ({ teamSize, substitutes }: TeamRules) => teamSize + substitutes;
export const isComplete = (memberCount: number, teamSize: number) => memberCount >= teamSize;
// Whether one member fewer costs the team its place.
export const losesPlace = (memberCount: number, teamSize: number) => memberCount === teamSize;

// Players and substitutes, in the order the members joined.
export const teamLineup = <T>(members: readonly T[], teamSize: number) =>
  ({ players: members.slice(0, teamSize), substitutes: members.slice(teamSize) });

// How many more accounts the captain may invite right now.
export const freeInvitationSlots = (rules: TeamRules, memberCount: number, invitationCount: number) =>
  Math.max(0, teamCapacity(rules) - memberCount - invitationCount);

export const teamStatusLabel = (memberCount: number, teamSize: number, texts: Texts['tournaments']) =>
  isComplete(memberCount, teamSize) ? texts.labels.teamStatus.complete : texts.labels.teamStatus.incomplete(memberCount, teamSize);

export function normalizeTeamName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = cleanText(value);
  const length = characterCount(name);
  return length >= minimumTeamNameLength && length <= maximumTeamNameLength && !name.includes('\0') ? name : null;
}

export function foundProblem(state: TournamentState, participating: boolean): 'cancelled' | 'already' | 'closed' | null {
  if (state === 'cancelled') return 'cancelled';
  if (participating) return 'already';
  return state === 'open' ? null : 'closed';
}

type Team = { memberCount: number; open: boolean };

// A new member is refused if the team has no room, or if they would complete it while the tournament is full.
function roomProblem(occupancy: Occupancy, memberCount: number, rules: TeamRules): 'team-full' | 'full' | null {
  if (memberCount >= teamCapacity(rules)) return 'team-full';
  return memberCount + 1 === rules.teamSize && isFull(occupancy) ? 'full' : null;
}

// Why an account cannot join a team, openly or by accepting an invitation, or null if it can.
export function joinProblem(
  state: TournamentState, occupancy: Occupancy, team: Team, rules: TeamRules, participating: boolean, invited: boolean,
): 'cancelled' | 'already' | 'closed' | 'invite-only' | 'team-full' | 'full' | null {
  if (state === 'cancelled') return 'cancelled';
  if (participating) return 'already';
  if (state !== 'open') return 'closed';
  if (!team.open && !invited) return 'invite-only';
  return roomProblem(occupancy, team.memberCount, rules);
}

// The leader adds members after the deadline too. After the start the places are fixed, so a member only joins a
// team that holds one.
export function admitMemberProblem(
  state: TournamentState, occupancy: Occupancy, memberCount: number, rules: TeamRules, participating: boolean,
  holdsPlace: boolean,
): 'cancelled' | 'already' | 'started' | 'team-full' | 'full' | null {
  if (state === 'cancelled') return 'cancelled';
  if (participating) return 'already';
  if (!hasStarted(state)) return roomProblem(occupancy, memberCount, rules);
  if (!holdsPlace) return 'started';
  return memberCount >= teamCapacity(rules) ? 'team-full' : null;
}

// Inviting, withdrawing an invitation and opening the team are the captain's alone, until the deadline.
export function captainActionProblem(
  state: TournamentState, captain: boolean,
): 'not-captain' | 'cancelled' | 'closed' | null {
  if (!captain) return 'not-captain';
  if (state === 'cancelled') return 'cancelled';
  return state === 'open' ? null : 'closed';
}

// Why the captain cannot invite this account, once `captainActionProblem` lets them invite at all.
export function inviteProblem(
  rules: TeamRules, memberCount: number, invitationCount: number,
  invitee: { participating: boolean; invited: boolean },
): 'already' | 'already-invited' | 'no-slot' | null {
  if (invitee.participating) return 'already';
  if (invitee.invited) return 'already-invited';
  return freeInvitationSlots(rules, memberCount, invitationCount) === 0 ? 'no-slot' : null;
}

// Removing members, handing over the captaincy and dissolving: the captain until the deadline, the leader until
// the tournament is cancelled.
export function teamChangeProblem(
  state: TournamentState, actor: { captain: boolean; leader: boolean },
): 'cancelled' | 'not-captain' | 'closed' | null {
  if (state === 'cancelled') return 'cancelled';
  if (actor.leader) return null;
  if (!actor.captain) return 'not-captain';
  return state === 'open' ? null : 'closed';
}

// A team that holds a place cannot be dissolved once the tournament has started.
export const dissolveProblem = (state: TournamentState, holdsPlace: boolean): 'started' | null =>
  hasStarted(state) && holdsPlace ? 'started' : null;

// The captain leaves only after handing over.
export function leaveProblem(
  state: TournamentState, member: boolean, captain: boolean,
): 'cancelled' | 'not-member' | 'closed' | 'is-captain' | null {
  if (state === 'cancelled') return 'cancelled';
  if (!member) return 'not-member';
  if (state !== 'open') return 'closed';
  return captain ? 'is-captain' : null;
}
