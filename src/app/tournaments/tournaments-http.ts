// The form fields and answers shared by the routes of the tournaments.
import { failure } from '@/app/route-http';
import { localeOf, type Language } from '@/domain/i18n/languages';
import type { Texts } from '@/domain/i18n/texts';
import {
  groupStageLimits, maximumRoundRobinEntries, minimumRoundRobinEntries,
} from '@/domain/tournament-groups';
import { maximumScore, minimumKnockoutEntries, roundKeyLabel } from '@/domain/tournament-knockout';
import { maximumAttemptLimit, maximumPoints } from '@/domain/tournament-leaderboard';
import { maximumDisputeReasonLength } from '@/domain/tournament-results';
import { maximumTeamNameLength, minimumTeamNameLength } from '@/domain/tournament-teams';
import {
  maximumGameModeLength, maximumTournamentLocationLength, maximumTournamentTitleLength, maximumRulesLength,
  substitutesRange, teamSizeRange, tournamentFormats, type TournamentInputProblem,
} from '@/domain/tournaments';
import type { TournamentRejection } from '@/server/tournaments';

export const tournamentFields = (form: FormData | null) => ({
  title: form?.get('title'),
  format: form?.get('format'),
  maxParticipants: form?.get('maxParticipants'),
  startsAt: form?.get('startsAt'),
  registrationClosesAt: form?.get('registrationClosesAt'),
  location: form?.get('location'),
  gameMode: form?.get('gameMode'),
  rules: form?.get('rules'),
  entryKind: form?.get('entryKind') ?? undefined,
  teamSize: form?.get('teamSize'),
  substitutes: form?.get('substitutes'),
  thirdPlace: form?.get('thirdPlace'),
  groupCount: form?.get('groupCount'),
  advancing: form?.get('advancing'),
  scoring: form?.get('scoring'),
  attemptLimit: form?.get('attemptLimit'),
});

const [knockout] = tournamentFormats;

function problemMessage(problem: TournamentInputProblem, texts: Texts, language: Language) {
  const messages = texts.tournamentsServer.problems;
  switch (problem) {
    case 'title': return messages.title(maximumTournamentTitleLength);
    case 'team-size': return messages['team-size'](teamSizeRange.minimum, teamSizeRange.maximum);
    case 'substitutes': return messages.substitutes(substitutesRange.minimum, substitutesRange.maximum);
    case 'attempt-limit': return messages['attempt-limit'](maximumAttemptLimit);
    case 'max': return messages.max(knockout.minimum, knockout.maximum);
    case 'max-round-robin': return messages['max-round-robin'](minimumRoundRobinEntries, maximumRoundRobinEntries);
    case 'location': return messages.location(maximumTournamentLocationLength);
    case 'game-mode': return messages['game-mode'](maximumGameModeLength);
    case 'rules': return messages.rules(maximumRulesLength.toLocaleString(localeOf(language)));
    default: return messages[problem];
  }
}

type Rejection = Extract<TournamentRejection, string>;

const statuses: Record<Rejection, number> = {
  forbidden: 403, 'not-found': 404, cancelled: 409, closed: 409, full: 409, already: 409, 'not-registered': 409,
  'unknown-account': 422, 'wrong-kind': 409, 'kind-locked': 409, 'team-name': 422, 'name-taken': 409, 'team-gone': 409,
  'team-full': 409, 'invite-only': 403, 'not-captain': 403, 'is-captain': 409, 'not-member': 409, 'already-invited': 409,
  'no-slot': 409, 'invitation-gone': 409, started: 409, finished: 409, 'still-open': 409, 'too-few': 409, 'not-drawn': 409,
  'seeding-changed': 409, 'settings-locked': 409, 'too-few-round-robin': 409, 'groups-open': 409, 'knockout-started': 409,
  'group-closed': 409, 'attempt-value': 422, 'attempt-limit': 409, 'attempt-gone': 404, 'attempt-decided': 409,
  'attempts-open': 409, 'not-closed': 409, 'has-attempts': 409, 'start-locked': 422, 'not-running': 409, 'match-gone': 404,
  'match-waiting': 409, decided: 409, score: 422, draw: 422, 'round-time': 422, 'dependents-changed': 409,
  'not-decided': 409, walkover: 409, withdrawn: 409, 'not-withdrawn': 409, 'entry-gone': 404, 'not-your-match': 403,
  'reported-by-other': 409, 'no-report': 409, 'own-report': 403, 'report-changed': 409, disputed: 409, unchanged: 409,
  reason: 422, 'version-missing': 422,
};

function rejectionMessage(rejection: Rejection, texts: Texts, language: Language) {
  const messages = texts.tournamentsServer.rejections;
  switch (rejection) {
    case 'team-name': return messages['team-name'](minimumTeamNameLength, maximumTeamNameLength);
    case 'too-few': return messages['too-few'](minimumKnockoutEntries);
    case 'too-few-round-robin': return messages['too-few-round-robin'](minimumRoundRobinEntries);
    case 'attempt-value': return messages['attempt-value'](maximumPoints.toLocaleString(localeOf(language)));
    case 'score': return messages.score(maximumScore);
    case 'reason': return messages.reason(maximumDisputeReasonLength);
    default: return messages[rejection];
  }
}

export function tournamentFailure(rejection: TournamentRejection, texts: Texts, language: Language) {
  const messages = texts.tournamentsServer;
  if (typeof rejection === 'string') {
    // The start is a field of the form.
    return failure(statuses[rejection], rejectionMessage(rejection, texts, language), rejection === 'start-locked' ? 'start' : rejection);
  }
  if ('groupsNeed' in rejection) {
    const { minimum } = groupStageLimits(rejection.groupsNeed);
    return failure(409, messages.groupsNeed(rejection.groupsNeed, minimum), 'too-few');
  }
  if ('roundOrder' in rejection) {
    const message = rejection.roundOrder === 'third_place'
      ? messages.thirdPlaceOrder
      : messages.roundOrder(roundKeyLabel(rejection.roundOrder, texts.tournaments));
    return failure(422, message, rejection.roundOrder);
  }
  if ('roundBeforeStart' in rejection) {
    return failure(422, messages.roundBeforeStart(roundKeyLabel(rejection.roundBeforeStart, texts.tournaments)), 'start');
  }
  if ('entries' in rejection) return failure(422, messages.entries(rejection.entries), 'max');
  // All limits of the maximum belong to the same field.
  const field = rejection.problem.startsWith('max-') ? 'max' : rejection.problem;
  return failure(422, problemMessage(rejection.problem, texts, language), field);
}
