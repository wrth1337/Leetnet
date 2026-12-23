// The running tournaments and the latest results of the projector view. Everybody who is signed in reads tournaments, so nothing here is
// hidden from anyone; reports and disputes stay out of the slides.
import 'server-only';
import type { Language } from '@/domain/i18n/languages';
import { textsFor } from '@/domain/i18n/texts';
import type { ScreenResult } from '@/domain/screen';
import { screenTournament, type ScreenTournament } from '@/domain/screen-tournaments';
import type { Scoring } from '@/domain/tournament-leaderboard';
import { formatDay, formatRelativeTime } from '@/domain/time-format';
import { tournamentState, type TournamentFormat } from '@/domain/tournaments';
import { getDatabasePool } from './database';
import { readBrackets } from './tournament-bracket';
import { finishedSql } from './tournament-change';
import { readAttemptsOf } from './tournament-leaderboard';

type Row = {
  id: string; title: string; format: TournamentFormat; scoring: Scoring | null; groupCount: number | null;
  advancing: number | null; startsAt: Date; registrationClosesAt: Date; startedAt: Date | null;
  knockoutStartedAt: Date | null; drawnEntries: number | null; finished: boolean;
};

export async function listScreenTournaments(language: Language, now: Date): Promise<ScreenTournament[]> {
  const { rows } = await getDatabasePool().query<Row>(
    `SELECT t.id::text AS id, t.title, t.format, t.scoring, t.group_count AS "groupCount", t.advancing,
       t.starts_at AS "startsAt", t.registration_closes_at AS "registrationClosesAt", t.started_at AS "startedAt",
       t.knockout_started_at AS "knockoutStartedAt", t.drawn_entries AS "drawnEntries", ${finishedSql('t')} AS finished
     FROM tournaments t
     WHERE t.cancelled_at IS NULL AND (t.started_at IS NOT NULL OR (t.format = 'leaderboard' AND t.starts_at <= $1))
     ORDER BY t.starts_at, t.id`,
    [now],
  );
  const running = rows.filter((row) => tournamentState({
    format: row.format, startsAt: row.startsAt.toISOString(),
    registrationClosesAt: row.registrationClosesAt.toISOString(), cancelledAt: null,
    startedAt: row.startedAt?.toISOString() ?? null, finished: row.finished,
  }, now.getTime()) === 'running');
  // Nobody in particular is looking: nothing is marked as one's own.
  const [brackets, attempts] = await Promise.all([
    readBrackets({ id: '' }, running.map(({ id, drawnEntries, startedAt }) => ({ id, drawnEntries, started: startedAt !== null })), false),
    readAttemptsOf(running.filter((row) => row.format === 'leaderboard').map((row) => row.id)),
  ]);
  const texts = textsFor(language);
  const words = { tournaments: texts.tournaments, ...texts.screen.stages };
  return running.flatMap((row) => screenTournament({
    ...row, knockoutStartedAt: row.knockoutStartedAt?.toISOString() ?? null,
    ...brackets.get(row.id)!, attempts: attempts.get(row.id) ?? [],
  }, words, language) ?? []);
}

// The results entered or corrected last, over all tournaments that were not cancelled, also finished ones. Only played
// scores: a walkover has none, and the attempts of a leaderboard have no pairing.
export async function listScreenResults(language: Language, now: Date, limit: number): Promise<ScreenResult[]> {
  const { rows } = await getDatabasePool().query<Omit<ScreenResult, 'age'> & { decidedAt: Date }>(
    `SELECT m.id::text AS id, t.title AS tournament, coalesce(ht.name, ha.nickname) AS home,
       coalesce(at.name, aa.nickname) AS away, m.home_score AS "homeScore", m.away_score AS "awayScore",
       m.decided_at AS "decidedAt"
     FROM tournament_matches m
     JOIN tournaments t ON t.id = m.tournament_id
     JOIN tournament_entries h ON h.id = m.home_entry_id
     LEFT JOIN accounts ha ON ha.id = h.account_id
     LEFT JOIN tournament_teams ht ON ht.id = h.team_id
     JOIN tournament_entries a ON a.id = m.away_entry_id
     LEFT JOIN accounts aa ON aa.id = a.account_id
     LEFT JOIN tournament_teams at ON at.id = a.team_id
     WHERE m.home_score IS NOT NULL AND t.cancelled_at IS NULL
     ORDER BY m.decided_at DESC, m.id DESC
     LIMIT $1`,
    [limit],
  );
  return rows.map(({ decidedAt, ...result }) => ({
    ...result,
    age: formatRelativeTime(language, decidedAt.getTime(), now.getTime()) ?? formatDay(language, decidedAt),
  }));
}
