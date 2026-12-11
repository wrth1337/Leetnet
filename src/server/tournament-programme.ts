// Reads what the programme needs of the tournaments; the items are formed by domain/tournament-programme.
import 'server-only';
import type { Language } from '@/domain/i18n/languages';
import { textsFor } from '@/domain/i18n/texts';
import type { ScheduleItem } from '@/domain/schedule';
import { tournamentScheduleItems, type ProgrammeTournament } from '@/domain/tournament-programme';
import { getDatabasePool } from './database';
import { finishedSql } from './tournament-change';

export async function listTournamentScheduleItems(language: Language): Promise<ScheduleItem[]> {
  const { rows } = await getDatabasePool().query<
    Omit<ProgrammeTournament, 'startsAt' | 'startedAt' | 'cancelledAt'> & { startsAt: Date; startedAt: Date | null }
  >(
    `SELECT t.id::text AS id, t.title, t.format, t.group_count AS "groupCount", t.advancing,
       t.third_place AS "thirdPlace", t.max_participants AS "maxParticipants", t.location,
       t.starts_at AS "startsAt", t.started_at AS "startedAt", ${finishedSql('t')} AS finished,
       (SELECT count(*)::int FROM tournament_entries e WHERE e.tournament_id = t.id) AS "entryCount",
       coalesce((SELECT json_object_agg(r.round_key, r.starts_at)
                 FROM tournament_round_times r WHERE r.tournament_id = t.id), '{}') AS "roundTimes"
     FROM tournaments t WHERE t.cancelled_at IS NULL ORDER BY t.starts_at, t.id`,
  );
  return tournamentScheduleItems(rows.map((row) => ({
    ...row,
    cancelledAt: null,
    startsAt: row.startsAt.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null,
    // JSON spells timestamps in its own way.
    roundTimes: Object.fromEntries(
      Object.entries(row.roundTimes).map(([key, time]) => [key, new Date(time!).toISOString()]),
    ),
  })), textsFor(language).tournaments);
}
