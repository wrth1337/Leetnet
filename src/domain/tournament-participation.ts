// What the tournaments of one account mean for the home page ("Your games") and for its profile.
import type { Texts } from './i18n/texts';
import { matchTab, settledPlaces, type MatchTab } from './tournament-groups';
import { isDecided } from './tournament-knockout';
import { describeMatches } from './tournament-matches';
import { actingSide, matchActions, otherSide } from './tournament-results';
import { stateLabel, tournamentState, type TournamentDetail } from './tournaments';

// A tournament as one of its participants sees it: `competitors[].mine` marks the own entry.
export type Participation = Pick<TournamentDetail,
  | 'id' | 'title' | 'format' | 'entryKind' | 'startsAt' | 'registrationClosesAt' | 'cancelledAt' | 'startedAt'
  | 'finished' | 'maxParticipants' | 'entryCount' | 'groupCount' | 'advancing' | 'knockoutStartedAt' | 'roundTimes'
  | 'competitors' | 'matches' | 'scoring' | 'attempts'
> & {
  // The team of the account, also while it is too small to take part.
  teamName: string | null;
};

export type OwnGame = {
  tournamentId: string;
  tournamentTitle: string;
  // Null before the start: the row stands for the tournament itself.
  match: {
    id: string;
    tab: MatchTab;
    // "Dora", or where the opponent comes from: "Winner of match 5".
    opponent: string;
    round: string;
    // What this account does next: confirm a reported result, report one, or only look at the match.
    action: 'confirm' | 'report' | 'open';
    // The result of the opponent that waits for the confirmation, the opponent's score first.
    reported: { theirs: number; own: number } | null;
  } | null;
  // Null for a round without an announced time.
  startsAt: string | null;
};

const gamesOnHomePage = 3;

function gamesOf(tournament: Participation, accountId: string, now: number, texts: Texts['tournaments']): OwnGame[] {
  const state = tournamentState(tournament, now);
  const own = tournament.competitors.find((competitor) => competitor.mine);
  if (!own || own.withdrawn || state === 'cancelled' || state === 'finished') return [];
  const of = { tournamentId: tournament.id, tournamentTitle: tournament.title };
  // A leaderboard has no matches; it is something ahead only until it begins.
  const ahead = tournament.format === 'leaderboard' ? state === 'open' : !tournament.startedAt;
  if (ahead) return [{ ...of, match: null, startsAt: tournament.startsAt }];
  const described = describeMatches(tournament, tournament.matches, tournament.entryCount, texts);
  return described.ordered
    .filter((match) => !isDecided(match) && (match.homeEntryId === own.entryId || match.awayEntryId === own.entryId))
    .map((match) => {
      const home = match.homeEntryId === own.entryId;
      const actions = matchActions(state, match, actingSide(match, tournament.competitors, accountId), false);
      const confirm = actions.includes('confirm');
      return {
      ...of,
      match: {
        id: match.id,
        tab: matchTab(tournament.format, match.group),
        opponent: described.nameOf(match, otherSide(home ? 'home' : 'away')),
        round: described.roundNameOf(match),
        action: confirm ? 'confirm' as const : actions.includes('report') ? 'report' as const : 'open' as const,
        reported: confirm && match.report ? {
          theirs: home ? match.report.awayScore : match.report.homeScore,
          own: home ? match.report.homeScore : match.report.awayScore,
        } : null,
      },
      startsAt: described.timeOf(match) ?? null,
      };
    });
}

// What waits for a confirmation first, then by the announced start; rounds without a time come last.
export function ownGames(
  tournaments: readonly Participation[], accountId: string, now: number, texts: Texts['tournaments'],
): OwnGame[] {
  const time = (game: OwnGame) => (game.startsAt ? Date.parse(game.startsAt) : Number.MAX_SAFE_INTEGER);
  return tournaments
    .flatMap((tournament) => gamesOf(tournament, accountId, now, texts))
    .sort((a, b) => Number(b.match?.action === 'confirm') - Number(a.match?.action === 'confirm') || time(a) - time(b))
    .slice(0, gamesOnHomePage);
}

export type ProfileTournament = {
  id: string;
  title: string;
  startsAt: string;
  teamName: string | null;
  // The settled place, or else how the tournament stands.
  status: { text: string; tone: 'success' | 'warning' | 'danger' | 'neutral' };
};

function statusOf(tournament: Participation, now: number, texts: Texts['tournaments']): ProfileTournament['status'] {
  const state = tournamentState(tournament, now);
  const own = tournament.competitors.find((competitor) => competitor.mine);
  if (state !== 'cancelled' && own) {
    const place = settledPlaces(tournament, state, texts).get(own.entryId);
    if (place) return { text: place, tone: 'neutral' };
    if (own.withdrawn) return { text: texts.labels.droppedOut, tone: 'neutral' };
  }
  return stateLabel(state, tournament, texts);
}

// The latest first.
export function profileTournaments(
  tournaments: readonly Participation[], now: number, texts: Texts['tournaments'],
): ProfileTournament[] {
  return [...tournaments]
    .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt))
    .map((tournament) => ({
      id: tournament.id, title: tournament.title, startsAt: tournament.startsAt, teamName: tournament.teamName,
      status: statusOf(tournament, now, texts),
    }));
}
