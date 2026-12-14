// The programme of the event. Every signed-in account reads it; changing it needs the right "Maintain the schedule".
// After a change every open programme loads again.
import 'server-only';
import { isEntityId } from '@/domain/entity-id';
import {
  canManageSchedule, currentAndNextItems, formatScheduleTimeFrom, inScheduleOrder, normalizeScheduleInput,
  type Schedule, type ScheduleInputProblem,
} from '@/domain/schedule';
import { getDatabasePool } from './database';
import { isPartEnabled } from './features';
import { publishToAll } from './realtime/hub';
import { listTournamentScheduleItems } from './tournament-programme';
import type { Language } from '@/domain/i18n/languages';

type Actor = Parameters<typeof canManageSchedule>[0];
type Fields = Parameters<typeof normalizeScheduleInput>[0];

export type ScheduleRejection = 'forbidden' | 'not-found' | { problem: ScheduleInputProblem };

// No content in the event: every client reloads the programme.
const scheduleChanged = () => publishToAll('schedule:changed', {});

async function listScheduleItems(): Promise<Schedule['items']> {
  const { rows } = await getDatabasePool().query<{
    id: string; title: string; startsAt: Date; endsAt: Date | null; location: string | null; description: string;
  }>(
    `SELECT id::text AS id, title, starts_at AS "startsAt", ends_at AS "endsAt", location, description
     FROM schedule_items ORDER BY starts_at, id`,
  );
  return rows.map((row) => ({
    ...row, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt?.toISOString() ?? null,
  }));
}

// The stored items together with those of the tournaments.
async function listProgramme(language: Language): Promise<Schedule['items']> {
  const [stored, tournaments] = await Promise.all([
    listScheduleItems(),
    isPartEnabled('tournament-times').then((shown) => shown ? listTournamentScheduleItems(language) : []),
  ]);
  return inScheduleOrder([...stored, ...tournaments]);
}

export async function readSchedule(account: Actor, language: Language): Promise<Schedule> {
  const items = await listProgramme(language);
  return { now: new Date().toISOString(), canManage: canManageSchedule(account), items };
}

export type HomeScheduleEntry = {
  id: string; title: string; time: string; location: string | null; running: boolean;
  // Set for the item of a tournament, which opens that tournament.
  tournamentId: string | null;
};

// The section of the home page: `total` tells an empty programme apart from one that is over.
export async function loadHomeSchedule(language: Language, now = new Date()): Promise<{ total: number; entries: HomeScheduleEntry[] }> {
  const items = await listProgramme(language);
  return {
    total: items.length,
    entries: currentAndNextItems(items, now.getTime()).map(({ id, title, startsAt, endsAt, location, state, tournament }) => ({
      id, title, location, running: state === 'running', tournamentId: tournament?.id ?? null,
      time: formatScheduleTimeFrom(language, new Date(startsAt), endsAt ? new Date(endsAt) : null, now),
    })),
  };
}

export async function createScheduleItem(
  account: Actor & { id: string }, fields: Fields,
): Promise<ScheduleRejection | { id: string }> {
  if (!canManageSchedule(account)) return 'forbidden';
  const input = normalizeScheduleInput(fields);
  if ('problem' in input) return input;
  const { rows: [created] } = await getDatabasePool().query<{ id: string }>(
    `INSERT INTO schedule_items (title, starts_at, ends_at, location, description, author_id)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id::text AS id`,
    [input.title, input.startsAt, input.endsAt, input.location, input.description, account.id],
  );
  scheduleChanged();
  return { id: created!.id };
}

export async function updateScheduleItem(
  account: Actor, id: string, fields: Fields,
): Promise<ScheduleRejection | 'saved'> {
  if (!canManageSchedule(account)) return 'forbidden';
  if (!isEntityId(id)) return 'not-found';
  const input = normalizeScheduleInput(fields);
  if ('problem' in input) return input;
  const { rowCount } = await getDatabasePool().query(
    `UPDATE schedule_items
     SET title = $2, starts_at = $3, ends_at = $4, location = $5, description = $6, updated_at = CURRENT_TIMESTAMP
     WHERE id = $1`,
    [id, input.title, input.startsAt, input.endsAt, input.location, input.description],
  );
  if (!rowCount) return 'not-found';
  scheduleChanged();
  return 'saved';
}

export async function deleteScheduleItem(account: Actor, id: string): Promise<'forbidden' | 'not-found' | 'deleted'> {
  if (!canManageSchedule(account)) return 'forbidden';
  if (!isEntityId(id)) return 'not-found';
  const { rowCount } = await getDatabasePool().query('DELETE FROM schedule_items WHERE id = $1', [id]);
  if (!rowCount) return 'not-found';
  scheduleChanged();
  return 'deleted';
}
