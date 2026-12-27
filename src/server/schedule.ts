// The programme of the event. Every signed-in account reads it; changing it needs the right "Maintain the schedule".
// After a change every open programme loads again.
import 'server-only';
import { parseVersion, type VersionConflict } from '@/domain/edit-version';
import { isEntityId } from '@/domain/entity-id';
import {
  canManageSchedule, formatScheduleEnd, formatScheduleTimeFrom, homeProgramme, inScheduleOrder, normalizeScheduleInput,
  type Schedule, type ScheduleInput, type ScheduleInputProblem,
} from '@/domain/schedule';
import { recordAdminEvent } from './admin-events';
import { getDatabasePool, inTransaction } from './database';
import { isPartEnabled } from './features';
import { publishToAll } from './realtime/hub';
import { listTournamentScheduleItems } from './tournament-programme';
import { localeOf, type Language } from '@/domain/i18n/languages';
import { textsFor } from '@/domain/i18n/texts';
import { formatClock } from '@/domain/time-format';

type Actor = Parameters<typeof canManageSchedule>[0];
type Fields = Parameters<typeof normalizeScheduleInput>[0];

export type ScheduleRejection = 'forbidden' | 'not-found' | { problem: ScheduleInputProblem };
// `outdated` carries what is stored for someone who saved an older version of it.
export type ScheduleConflict = { outdated: VersionConflict<ScheduleStored> };

// No content in the event: every client reloads the programme.
const scheduleChanged = () => publishToAll('schedule:changed', {});

async function listScheduleItems(): Promise<Schedule['items']> {
  const { rows } = await getDatabasePool().query<{
    id: string; title: string; startsAt: Date; endsAt: Date | null; location: string | null; description: string;
    version: number;
  }>(
    `SELECT id::text AS id, title, starts_at AS "startsAt", ends_at AS "endsAt", location, description, version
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

type HomeScheduleEntry = {
  // `time` is the start, `until` the stored end; both are clock times of today's programme.
  id: string; title: string; time: string; until: string | null; location: string | null; running: boolean;
  // Set for the item of a tournament, which opens that tournament.
  tournamentId: string | null;
};

export type HomeSchedule = {
  // All items there are: tells an empty programme apart from one that has nothing more today.
  total: number;
  // What is running, as one card; `detail` names the places and an end that all of it shares.
  now: { titles: string; detail: string; href: string } | null;
  next: { time: string; startsIn: string; title: string; location: string | null; href: string } | null;
  today: HomeScheduleEntry[];
};

const addressOf = (items: readonly Schedule['items'][number][]) => {
  const [first, ...more] = items;
  return more.length === 0 && first?.tournament ? `/tournaments/${first.tournament.id}` : '/schedule';
};

function startsIn(language: Language, milliseconds: number): string {
  const texts = textsFor(language).home.schedule.startsIn;
  const minutes = Math.ceil(milliseconds / 60_000);
  if (minutes < 60) return texts.minutes(minutes);
  const hours = Math.round(minutes / 60);
  return hours < 24 ? texts.hours(hours) : texts.days(Math.round(hours / 24));
}

export async function loadHomeSchedule(language: Language, now = new Date()): Promise<HomeSchedule> {
  const items = await listProgramme(language);
  const { running, next, today } = homeProgramme(items, now.getTime());
  const places = [...new Set(running.flatMap((item) => item.location ?? []))];
  // One end for the card only where it is true for everything in it.
  const shared = running.every((item) => item.endsAt === running[0]!.endsAt) ? running[0] : undefined;
  const until = (item: Schedule['items'][number]) =>
    item.endsAt ? formatScheduleEnd(language, new Date(item.startsAt), new Date(item.endsAt)) : null;
  return {
    total: items.length,
    now: running.length === 0 ? null : {
      titles: running.map((item) => item.title).join(' · '),
      detail: [
        new Intl.ListFormat(localeOf(language), { type: 'conjunction' }).format(places),
        shared?.endsAt ? textsFor(language).home.schedule.until(until(shared)!) : '',
      ].filter(Boolean).join(' · '),
      href: addressOf(running),
    },
    next: next && {
      time: formatScheduleTimeFrom(language, new Date(next.startsAt), null, now),
      startsIn: startsIn(language, Date.parse(next.startsAt) - now.getTime()),
      title: next.title,
      location: next.location,
      href: addressOf([next]),
    },
    today: today.map((item) => ({
      id: item.id, title: item.title, location: item.location, running: item.state === 'running',
      tournamentId: item.tournament?.id ?? null,
      time: formatClock(language, new Date(item.startsAt)),
      until: until(item),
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
  account: Actor & { id: string }, id: string, loadedVersion: unknown, fields: Fields,
): Promise<ScheduleRejection | ScheduleConflict | 'version-missing' | 'saved'> {
  if (!canManageSchedule(account)) return 'forbidden';
  if (!isEntityId(id)) return 'not-found';
  const input = normalizeScheduleInput(fields);
  if ('problem' in input) return input;
  // Without the version there is nothing to compare with, and saving would overwrite blindly.
  const version = parseVersion(loadedVersion);
  if (version === null) return 'version-missing';
  const { rowCount } = await getDatabasePool().query(
    `UPDATE schedule_items
     SET title = $2, starts_at = $3, ends_at = $4, location = $5, description = $6, updated_at = CURRENT_TIMESTAMP,
       version = version + 1, updated_by = $8
     WHERE id = $1 AND version = $7`,
    [id, input.title, input.startsAt, input.endsAt, input.location, input.description, version, account.id],
  );
  if (rowCount) {
    scheduleChanged();
    return 'saved';
  }
  return outdatedScheduleItem(id, input);
}

type ScheduleStored = {
  title: string; startsAt: string; endsAt: string | null; location: string | null; description: string;
};

// Why nothing was changed. An item that already says what was sent, e.g. because the answer to an earlier save got
// lost, counts as saved.
async function outdatedScheduleItem(id: string, input: ScheduleInput): Promise<ScheduleConflict | 'not-found' | 'saved'> {
  const { rows: [row] } = await getDatabasePool().query<{
    title: string; startsAt: Date; endsAt: Date | null; location: string | null; description: string;
    version: number; updatedAt: Date; changedBy: string | null;
  }>(
    `SELECT s.title, s.starts_at AS "startsAt", s.ends_at AS "endsAt", s.location, s.description, s.version,
            s.updated_at AS "updatedAt", u.nickname AS "changedBy"
     FROM schedule_items s LEFT JOIN accounts u ON u.id = s.updated_by WHERE s.id = $1`, [id],
  );
  if (!row) return 'not-found';
  const { version, updatedAt, changedBy, ...stored } = row;
  const current = { ...stored, startsAt: stored.startsAt.toISOString(), endsAt: stored.endsAt?.toISOString() ?? null };
  const same = current.title === input.title && current.startsAt === input.startsAt.toISOString()
    && current.endsAt === (input.endsAt?.toISOString() ?? null) && current.location === input.location
    && current.description === input.description;
  return same ? 'saved' : { outdated: { version, changedBy, changedAt: updatedAt.toISOString(), current } };
}

export async function deleteScheduleItem(account: Actor & { id: string }, id: string): Promise<'forbidden' | 'not-found' | 'deleted'> {
  if (!canManageSchedule(account)) return 'forbidden';
  if (!isEntityId(id)) return 'not-found';
  const deleted = await inTransaction(async (client) => {
    const { rows: [item] } = await client.query<{ title: string }>('DELETE FROM schedule_items WHERE id = $1 RETURNING title', [id]);
    if (!item) return false;
    await recordAdminEvent(client, account, { action: 'schedule-item.deleted', target: { id, name: item.title } });
    return true;
  });
  if (!deleted) return 'not-found';
  scheduleChanged();
  return 'deleted';
}
