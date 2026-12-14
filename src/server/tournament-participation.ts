// The tournaments one account takes part in, for the home page and its profile. Every signed-in account may read all
// tournaments, so no further right is checked here.
import 'server-only';
import { formatScheduleTimeFrom } from '@/domain/schedule';
import { formatDay } from '@/domain/time-format';
import {
  ownGames, profileTournaments, type Participation, type ProfileTournament,
} from '@/domain/tournament-participation';
import { getDatabasePool } from './database';
import { readBrackets } from './tournament-bracket';
import { readAttemptsOf } from './tournament-leaderboard';
import { selectTournaments, summaryOf, type TournamentRow } from './tournaments';
import type { Language } from '@/domain/i18n/languages';
import { textsFor } from '@/domain/i18n/texts';

// `ongoing` leaves out what is cancelled or finished.
async function readParticipations(accountId: string, ongoing = false): Promise<Participation[]> {
  // Only what the account takes part in is read, with the name of its team.
  const { rows: joined } = await getDatabasePool().query<TournamentRow & { teamName: string | null }>(
    `SELECT sel.*, (
       SELECT team.name FROM tournament_team_members m JOIN tournament_teams team ON team.id = m.team_id
       WHERE m.tournament_id = sel.id::bigint AND m.account_id = $1) AS "teamName"
     FROM (${selectTournaments}) sel
     WHERE sel.joined AND (NOT $2::boolean OR (sel."cancelledAt" IS NULL AND NOT sel.finished))
     ORDER BY sel."startsAt", sel.id::bigint`,
    [accountId, ongoing],
  );
  if (joined.length === 0) return [];
  const [brackets, attempts] = await Promise.all([
    readBrackets(
      { id: accountId }, joined.map((row) => ({ id: row.id, drawnEntries: row.drawnEntries, started: row.startedAt !== null })),
      false,
    ),
    readAttemptsOf(joined.filter((row) => row.format === 'leaderboard').map((row) => row.id)),
  ]);
  return joined.map((row) => {
    const { competitors, matches, roundTimes } = brackets.get(row.id)!;
    return {
      ...summaryOf(row),
      groupCount: row.groupCount, advancing: row.advancing,
      knockoutStartedAt: row.knockoutStartedAt?.toISOString() ?? null,
      scoring: row.scoring,
      attempts: attempts.get(row.id) ?? [],
      competitors, matches, roundTimes,
      teamName: row.teamName,
    };
  });
}

export type HomeGame = {
  key: string; href: string; title: string; detail: string;
  // 'tournament': it has not started yet.
  action: 'confirm' | 'report' | 'open' | 'tournament';
};

// "Your games" on the home page; empty if the account has nothing ahead.
export async function loadHomeGames(language: Language, accountId: string, now = new Date()): Promise<HomeGame[]> {
  const texts = textsFor(language).tournaments;
  const games = ownGames(await readParticipations(accountId, true), accountId, now.getTime(), texts);
  return games.map(({ tournamentId, tournamentTitle, match, startsAt }) => {
    const time = startsAt ? formatScheduleTimeFrom(language, new Date(startsAt), null, now) : null;
    return {
      key: match ? `match-${match.id}` : `tournament-${tournamentId}`,
      href: match ? `/tournaments/${tournamentId}/${match.tab}?match=${match.id}` : `/tournaments/${tournamentId}`,
      title: match ? texts.home.match(match.round, match.opponent) : tournamentTitle,
      // A result that waits says more than the announced time.
      detail: (match
        ? [tournamentTitle, match.reported ? texts.home.reported(match.opponent, match.reported.theirs, match.reported.own) : time]
        : [time && texts.home.starts(time)]).filter(Boolean).join(' · '),
      action: match?.action ?? 'tournament',
    };
  });
}

export async function loadProfileTournaments(
  language: Language, accountId: string, now = new Date(),
): Promise<(ProfileTournament & { date: string })[]> {
  return profileTournaments(await readParticipations(accountId), now.getTime(), textsFor(language).tournaments)
    .map((tournament) => ({ ...tournament, date: formatDay(language, new Date(tournament.startsAt)) }));
}
