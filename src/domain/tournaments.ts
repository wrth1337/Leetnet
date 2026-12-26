// The rules of tournaments, free of clock and database: the current time is always passed in.
import type { Texts } from './i18n/texts';
import { maximumBodyLength } from './content-input';
import { canPerformGlobalAction } from './permissions';
import {
  groupCounts, groupStageLimits, maximumRoundRobinEntries, minimumRoundRobinEntries,
} from './tournament-groups';
import { minimumEntriesForThirdPlace, type MatchResult, type Place, type RoundKey } from './tournament-knockout';
import { maximumAttemptLimit, scorings, scoringOf, type Attempt, type Scoring } from './tournament-leaderboard';
import type { MatchReport } from './tournament-results';
import { parseBerlinLocalTime, toBerlinLocalInput } from './schedule';
import { characterCount, cleanText } from './text';

export const manageTournamentsAction = 'tournaments.manage';

export function canManageTournaments(account: Parameters<typeof canPerformGlobalAction>[0]): boolean {
  return canPerformGlobalAction(account, manageTournamentsAction);
}

// Only the formats that work are offered; later steps add theirs here.
// The limits of a group stage also depend on the number of its groups, see `participantLimits`.
export const tournamentFormats = [
  { key: 'knockout', minimum: 2, maximum: 64 },
  { key: 'round_robin', minimum: minimumRoundRobinEntries, maximum: maximumRoundRobinEntries },
  { key: 'groups', minimum: 6, maximum: 64 },
  { key: 'leaderboard', minimum: 2, maximum: 64 },
] as const;
export type TournamentFormat = (typeof tournamentFormats)[number]['key'];

const formatOf = (key: unknown) => tournamentFormats.find((format) => format.key === key);
export const formatLabel = (key: TournamentFormat, texts: Texts['tournaments']) => texts.labels.formats[key];
export const participantLimits = (format: TournamentFormat, groupCount: number | null) =>
  format === 'groups' && groupCount ? groupStageLimits(groupCount) : formatOf(format)!;

export const maximumTournamentTitleLength = 120;
export const maximumTournamentLocationLength = 80;
export const maximumGameModeLength = 40;
export const maximumRulesLength = maximumBodyLength;

// Whether single accounts or teams take part.
export const entryKinds = [{ key: 'solo' }, { key: 'team' }] as const;
export type EntryKind = (typeof entryKinds)[number]['key'];
export const teamSizeRange = { minimum: 2, maximum: 10 } as const;
export const substitutesRange = { minimum: 0, maximum: 3 } as const;

export type TournamentInput = {
  title: string;
  format: TournamentFormat;
  entryKind: EntryKind;
  // Only a team tournament has them.
  teamSize: number | null;
  substitutes: number | null;
  // Only a leaderboard may go without one.
  maxParticipants: number | null;
  startsAt: Date;
  registrationClosesAt: Date;
  location: string | null;
  gameMode: string | null;
  rules: string;
  // Only takes effect with at least four entries in the knockout. A round robin has none.
  thirdPlace: boolean;
  // Only a group stage has them.
  groupCount: number | null;
  advancing: number | null;
  // Only a leaderboard has them; no limit means unlimited attempts.
  scoring: Scoring | null;
  attemptLimit: number | null;
};

export type TournamentInputProblem =
  | 'title' | 'format' | 'entry-kind' | 'team-size' | 'substitutes' | 'group-count' | 'advancing' | 'scoring' | 'attempt-limit' | 'max' | 'max-round-robin' | 'max-groups' | 'start' | 'deadline' | 'deadline-after-start' | 'location' | 'game-mode' | 'rules';

const text = (value: unknown) => (typeof value === 'string' ? cleanText(value) : '');
const fits = (value: string, maximum: number) => characterCount(value) <= maximum && !value.includes('\0');
const wholeNumber = (value: unknown) => (/^\d{1,4}$/.test(text(value)) ? Number(text(value)) : Number.NaN);
const within = (value: number, { minimum, maximum }: { minimum: number; maximum: number }) =>
  value >= minimum && value <= maximum;

export function normalizeTournamentInput(fields: {
  title: unknown; format: unknown; maxParticipants: unknown; startsAt: unknown; registrationClosesAt: unknown;
  location: unknown; gameMode: unknown; rules: unknown;
  entryKind?: unknown; teamSize?: unknown; substitutes?: unknown; thirdPlace?: unknown;
  groupCount?: unknown; advancing?: unknown; scoring?: unknown; attemptLimit?: unknown;
}): TournamentInput | { problem: TournamentInputProblem } {
  const title = text(fields.title);
  if (!title || !fits(title, maximumTournamentTitleLength)) return { problem: 'title' };
  const format = formatOf(fields.format);
  if (!format) return { problem: 'format' };
  const kind = entryKinds.find((entry) => entry.key === (fields.entryKind ?? 'solo'));
  if (!kind) return { problem: 'entry-kind' };
  const teams = kind.key === 'team';
  const teamSize = teams ? wholeNumber(fields.teamSize) : null;
  if (teamSize !== null && !within(teamSize, teamSizeRange)) return { problem: 'team-size' };
  const substitutes = teams ? wholeNumber(fields.substitutes) : null;
  if (substitutes !== null && !within(substitutes, substitutesRange)) return { problem: 'substitutes' };
  const grouped = format.key === 'groups';
  const groupCount = grouped ? wholeNumber(fields.groupCount) : null;
  if (grouped && !(groupCounts as readonly number[]).includes(groupCount!)) return { problem: 'group-count' };
  const advancing = grouped ? wholeNumber(fields.advancing) : null;
  if (grouped && advancing !== 1 && advancing !== 2) return { problem: 'advancing' };
  const leaderboard = format.key === 'leaderboard';
  const scoring = leaderboard ? scoringOf(fields.scoring)?.key ?? null : null;
  if (leaderboard && !scoring) return { problem: 'scoring' };
  const attemptLimit = leaderboard && text(fields.attemptLimit) ? wholeNumber(fields.attemptLimit) : null;
  if (attemptLimit !== null && !within(attemptLimit, { minimum: 1, maximum: maximumAttemptLimit })) {
    return { problem: 'attempt-limit' };
  }
  const maxParticipants = leaderboard && !text(fields.maxParticipants) ? null : wholeNumber(fields.maxParticipants);
  if (maxParticipants !== null && !within(maxParticipants, participantLimits(format.key, groupCount))) {
    return { problem: format.key === 'groups' ? 'max-groups' : format.key === 'round_robin' ? 'max-round-robin' : 'max' };
  }
  const startsAt = parseBerlinLocalTime(fields.startsAt);
  if (!startsAt) return { problem: 'start' };
  // A leaderboard has no deadline: it takes registrations until it is closed.
  const deadlineText = leaderboard ? '' : text(fields.registrationClosesAt);
  const registrationClosesAt = deadlineText ? parseBerlinLocalTime(deadlineText) : startsAt;
  if (!registrationClosesAt) return { problem: 'deadline' };
  if (registrationClosesAt > startsAt) return { problem: 'deadline-after-start' };
  const location = text(fields.location);
  if (!fits(location, maximumTournamentLocationLength)) return { problem: 'location' };
  const gameMode = text(fields.gameMode);
  if (!fits(gameMode, maximumGameModeLength)) return { problem: 'game-mode' };
  const rules = text(fields.rules);
  if (!fits(rules, maximumRulesLength)) return { problem: 'rules' };
  return {
    title, format: format.key, entryKind: kind.key, teamSize, substitutes, maxParticipants, startsAt, registrationClosesAt,
    location: location || null, gameMode: gameMode || null, rules,
    thirdPlace: fields.thirdPlace === 'on' && format.key !== 'round_robin' && !leaderboard
      && (grouped ? groupCount! * advancing! : maxParticipants!) >= minimumEntriesForThirdPlace,
    groupCount, advancing, scoring, attemptLimit,
  };
}

export type TournamentState = 'open' | 'closed' | 'running' | 'finished' | 'cancelled';

type Course = {
  format: TournamentFormat; startsAt: string;
  cancelledAt: string | null; registrationClosesAt: string; startedAt: string | null;
  // Started, and no match is left without a result; a leaderboard once it is closed.
  finished: boolean;
};

// Registration is closed from the deadline on. A leaderboard runs from its start, or from its first attempt.
export function tournamentState(
  { format, startsAt, cancelledAt, registrationClosesAt, startedAt, finished }: Course, now: number,
): TournamentState {
  if (cancelledAt) return 'cancelled';
  if (startedAt) return finished ? 'finished' : 'running';
  if (format === 'leaderboard') return now < Date.parse(startsAt) ? 'open' : 'running';
  return now < Date.parse(registrationClosesAt) ? 'open' : 'closed';
}

export const hasStarted = (state: TournamentState) => state === 'running' || state === 'finished';

// The state the rules of registration and teams go by: a running leaderboard still takes participants.
export const registrationState = (format: TournamentFormat, state: TournamentState): TournamentState =>
  format === 'leaderboard' && state === 'running' ? 'open' : state;

export type Occupancy = { entryCount: number; maxParticipants: number | null };

export const isFull = ({ entryCount, maxParticipants }: Occupancy) =>
  maxParticipants !== null && entryCount >= maxParticipants;

// Why an account cannot sign itself up, or null if it can.
export function registrationProblem(
  state: TournamentState, occupancy: Occupancy, joined: boolean,
): 'cancelled' | 'already' | 'closed' | 'full' | null {
  if (state === 'cancelled') return 'cancelled';
  if (joined) return 'already';
  if (state !== 'open') return 'closed';
  return isFull(occupancy) ? 'full' : null;
}

export function withdrawalProblem(state: TournamentState, joined: boolean): 'cancelled' | 'not-registered' | 'closed' | null {
  if (state === 'cancelled') return 'cancelled';
  if (!joined) return 'not-registered';
  return state === 'open' ? null : 'closed';
}

// The leader adds and removes participants after the deadline too, until the start, but never beyond the maximum.
export function admissionProblem(
  state: TournamentState, occupancy: Occupancy, joined: boolean,
): 'cancelled' | 'started' | 'already' | 'full' | null {
  if (state === 'cancelled') return 'cancelled';
  if (hasStarted(state)) return 'started';
  if (joined) return 'already';
  return isFull(occupancy) ? 'full' : null;
}

export const canRemoveEntries = (state: TournamentState) => state === 'open' || state === 'closed';
export const canCloseRegistration = (state: TournamentState) => state === 'open';
export const canCancel = (state: TournamentState) => state !== 'cancelled' && state !== 'finished';
// Asks for the start itself, not the state: a tournament cancelled while running keeps its matches and results.
export const canDelete = (startedAt: string | null) => startedAt === null;

// The maximum never drops below the number of those already registered.
export const maximumIsBelowEntries = ({ entryCount, maxParticipants }: Occupancy) =>
  maxParticipants !== null && maxParticipants < entryCount;

export function stateLabel(state: TournamentState, occupancy: Occupancy, texts: Texts['tournaments']) {
  const labels = texts.labels.states;
  if (state === 'cancelled') return { text: labels.cancelled, tone: 'danger' } as const;
  if (state === 'running') return { text: labels.running, tone: 'success' } as const;
  if (state === 'finished') return { text: labels.finished, tone: 'neutral' } as const;
  if (state === 'closed') return { text: labels.closed, tone: 'neutral' } as const;
  return isFull(occupancy)
    ? { text: labels.full, tone: 'warning' } as const
    : { text: labels.open, tone: 'success' } as const;
}

// The fields of the form as it holds them, keyed by their names. The same for a stored tournament and for an input, so
// that both compare field by field. A field the system does not use holds what the form would offer.
export function tournamentDraft(tournament: {
  title: string; format: TournamentFormat; entryKind: EntryKind; maxParticipants: number | null;
  startsAt: Date | string; registrationClosesAt: Date | string; location: string | null; gameMode: string | null;
  rules: string; teamSize: number | null; substitutes: number | null; thirdPlace: boolean; groupCount: number | null;
  advancing: number | null; scoring: string | null; attemptLimit: number | null;
}) {
  const start = toBerlinLocalInput(new Date(tournament.startsAt));
  const deadline = toBerlinLocalInput(new Date(tournament.registrationClosesAt));
  return {
    title: tournament.title,
    format: tournament.format,
    entryKind: tournament.entryKind,
    maxParticipants: String(tournament.maxParticipants ?? ''),
    startsAt: start,
    // A deadline equal to the start is the default, so it follows a moved start.
    registrationClosesAt: deadline === start ? '' : deadline,
    location: tournament.location ?? '',
    gameMode: tournament.gameMode ?? '',
    rules: tournament.rules,
    teamSize: String(tournament.teamSize ?? ''),
    substitutes: String(tournament.substitutes ?? ''),
    thirdPlace: tournament.thirdPlace ? 'on' : '',
    groupCount: String(tournament.groupCount ?? groupCounts[0]),
    advancing: String(tournament.advancing ?? 2),
    scoring: tournament.scoring ?? scorings[0].key,
    attemptLimit: String(tournament.attemptLimit ?? ''),
  };
}

export type TournamentDraft = ReturnType<typeof tournamentDraft>;

export type TournamentSummary = {
  id: string;
  title: string;
  format: TournamentFormat;
  entryKind: EntryKind;
  startsAt: string;
  registrationClosesAt: string;
  cancelledAt: string | null;
  startedAt: string | null;
  finished: boolean;
  maxParticipants: number | null;
  entryCount: number;
  // Whether the reading account takes part.
  joined: boolean;
};

// What the list view receives: the tournaments in the order of their start and the clock of the server.
export type TournamentList = { now: string; canManage: boolean; tournaments: TournamentSummary[] };

export type TournamentPerson = { accountId: string; nickname: string; firstName: string; lastName: string; seat: string | null };
export type TournamentEntry = TournamentPerson & {
  id: string;
  // Only told to leaders.
  disabled: boolean;
};

export type TournamentTeam = {
  id: string;
  name: string;
  open: boolean;
  captainId: string;
  // In the order they joined: the first ones are the players, the rest substitutes.
  members: (TournamentPerson & { disabled: boolean })[];
  // Only told to the captain and to leaders.
  invited: TournamentPerson[];
};

// An invitation to the reading account.
export type TeamInvitation = { teamId: string; teamName: string; inviterId: string; inviter: string; unread: boolean };

// Whoever holds a place in the bracket: an account or a team.
export type Competitor = {
  entryId: string;
  name: string;
  // Whether the reading account plays here.
  mine: boolean;
  // The account that reports and answers results: the player, or the captain of the team.
  actorId: string;
  // Dropped out after the start; the opponents of its remaining matches win without playing.
  withdrawn: boolean;
  // Dropped out before the knockout of a group stage started.
  withdrawnInGroups: boolean;
  // Both set from the start on; a knockout has no groups.
  group: number | null;
  seed: number | null;
  members: TournamentPerson[];
};

export type TournamentMatch = Place & MatchResult & {
  id: string;
  group: number | null;
  // What one side reported. Once the match is decided it is the report that was confirmed.
  report: MatchReport | null;
  decidedAt: string | null;
  decidedBy: { id: string; nickname: string } | null;
};

export type TournamentDetail = TournamentSummary & {
  // What the form and the dialog for the round times loaded; saving an older one is refused.
  version: number;
  roundTimesVersion: number;
  scoring: Scoring | null;
  attemptLimit: number | null;
  // Only a leaderboard has them, the latest first.
  attempts: Attempt[];
  thirdPlace: boolean;
  groupCount: number | null;
  advancing: number | null;
  // Set once the knockout of a group stage has started.
  knockoutStartedAt: string | null;
  roundTimes: Partial<Record<RoundKey, string>>;
  competitors: Competitor[];
  // Empty until the start.
  matches: TournamentMatch[];
  // The drawn order of the entries, only told to leaders and only before the start. Null without a valid draw.
  seeding: string[] | null;
  // The entries changed after the draw, so it has to be repeated. Only told to leaders.
  seedingOutdated: boolean;
  teamSize: number | null;
  substitutes: number | null;
  teams: TournamentTeam[];
  myInvitations: TeamInvitation[];
  location: string | null;
  gameMode: string | null;
  rules: string;
  entries: TournamentEntry[];
  // Active accounts that do not take part yet; empty for everyone but leaders and, in a team tournament, captains.
  candidates: TournamentPerson[];
};

export type TournamentData = { now: string; viewerId: string; canManage: boolean; tournament: TournamentDetail };

const sections = [
  { key: 'running', states: ['running'] },
  { key: 'open', states: ['open'] },
  { key: 'closed', states: ['closed'] },
  { key: 'over', states: ['finished', 'cancelled'] },
] as const;

// The list in sections; empty ones are left out. Past tournaments show the latest first.
export function groupTournaments(tournaments: readonly TournamentSummary[], now: number, texts: Texts['tournaments']) {
  return sections
    .map(({ key, states }) => {
      const items = tournaments.filter((tournament) =>
        (states as readonly TournamentState[]).includes(tournamentState(tournament, now)));
      return { key, heading: texts.labels.sections[key], tournaments: key === 'over' ? items.reverse() : items };
    })
    .filter((section) => section.tournaments.length > 0);
}

// "5/16 participants" or "3/8 teams"; without a maximum just "5 participants".
export function participantCount(
  { entryCount, maxParticipants, entryKind }: Occupancy & { entryKind: EntryKind }, texts: Texts['tournaments'],
) {
  const nouns = texts.labels.nouns;
  const noun = entryKind !== 'team' ? nouns.participants : maxParticipants === null && entryCount === 1 ? nouns.team : nouns.teams;
  return `${entryCount}${maxParticipants === null ? '' : `/${maxParticipants}`} ${noun}`;
}
