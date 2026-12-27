// Reads the log of administrative actions for its view. Only members of the group "Admin": there is no right that
// could be granted to others. The entries are written by admin-events.ts.
import 'server-only';
import { labelled } from '@/domain/admin-events';
import { adminLogPageSize, type LogEntry, type LogFilter, type LogPerson } from '@/domain/admin-log';
import { isAdmin } from '@/domain/permissions';
import { getDatabasePool } from './database';

export type AdminLog = {
  entries: LogEntry[];
  // The `before` of the next older part; null at the end.
  next: string | null;
  // Who occurs in the log at all, for the filter. Living accounts under their current nickname.
  persons: (LogPerson & { label: string | null })[];
};

type Row = {
  id: string; created_at: Date; actor_name: string | null; action: string; summary: string;
  target_kind: string; target_id: string | null; target_name: string | null;
};

// Where a target of each kind is found, if it still exists: one query per kind that occurs on the page.
const destinations: Record<string, { sql: string; href: (id: string, value: string) => string }> = {
  account: { sql: 'SELECT id, id AS value FROM accounts', href: (id) => `/admin/participants?id=${id}` },
  group: { sql: 'SELECT id, id AS value FROM groups', href: (id) => `/admin/permissions/groups?group=${id}` },
  room: { sql: 'SELECT id, id AS value FROM chat_rooms', href: (id) => `/admin/chat-rooms?id=${id}` },
  message: { sql: 'SELECT id, room_id AS value FROM chat_messages', href: (_id, room) => `/chat/rooms/${room}` },
  category: { sql: 'SELECT id, id AS value FROM file_categories', href: (id) => `/admin/files?id=${id}` },
  file: { sql: 'SELECT id, category_id AS value FROM files', href: (_id, category) => `/files/categories/${category}` },
  page: { sql: 'SELECT id, id AS value FROM pages', href: (id) => `/pages/${id}` },
  announcement: { sql: 'SELECT id, id AS value FROM announcements', href: (id) => `/announcements/${id}` },
  tournament: { sql: 'SELECT id, id AS value FROM tournaments', href: (id) => `/tournaments/${id}` },
};

async function linksOf(rows: readonly Row[]) {
  const links = new Map<string, string>();
  await Promise.all(Object.entries(destinations).map(async ([kind, { sql, href }]) => {
    const ids = rows.flatMap((row) => (row.target_kind === kind && row.target_id !== null ? [row.target_id] : []));
    if (ids.length === 0) return;
    const found = await getDatabasePool().query<{ id: string; value: string | null }>(
      `${sql} WHERE id = ANY($1::bigint[])`, [ids],
    );
    for (const { id, value } of found.rows) {
      if (value !== null) links.set(`${kind}:${id}`, href(id, value));
    }
  }));
  return links;
}

async function loadPersons(): Promise<AdminLog['persons']> {
  const { rows } = await getDatabasePool().query<{ id: string | null; name: string | null }>(
    // One index lookup per account instead of reading the whole log with every poll.
    `SELECT a.id, a.nickname AS name FROM accounts a
     WHERE (SELECT e.id FROM admin_events e WHERE e.actor_id = a.id LIMIT 1) IS NOT NULL
     UNION ALL SELECT DISTINCT NULL::bigint, actor_name FROM admin_events WHERE actor_id IS NULL
     ORDER BY name NULLS LAST, id`,
  );
  return rows.map(({ id, name }) => (
    id !== null ? { kind: 'account', id, label: name }
      : name !== null ? { kind: 'deleted', name, label: name } : { kind: 'none', label: null }
  ));
}

// The text search looks at what a line shows besides its time.
const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

async function loadRows({ person, kind, from, until, search, before }: LogFilter) {
  const conditions: string[] = [];
  const values: unknown[] = [];
  const add = (condition: (parameter: string) => string, value: unknown) => conditions.push(condition(`$${values.push(value)}`));
  if (person?.kind === 'account') add((p) => `actor_id = ${p}`, person.id);
  if (person?.kind === 'deleted') add((p) => `actor_id IS NULL AND actor_name = ${p}`, person.name);
  if (person?.kind === 'none') conditions.push('actor_id IS NULL AND actor_name IS NULL');
  if (kind) add((p) => `target_kind = ${p}`, kind);
  if (from) add((p) => `created_at >= ${p}`, from);
  if (until) add((p) => `created_at < ${p}`, until);
  if (search) add((p) => `search_text ILIKE ${p}`, likePattern(search));
  if (before) add((p) => `id < ${p}`, before);
  // One more than shown tells whether older entries exist.
  const { rows } = await getDatabasePool().query<Row>(
    `SELECT id, created_at, actor_name, action, summary, target_kind, target_id, target_name
     FROM admin_events ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
     ORDER BY id DESC LIMIT ${adminLogPageSize + 1}`,
    values,
  );
  return rows;
}

export async function readAdminLog(
  account: Parameters<typeof isAdmin>[0], filter: LogFilter,
): Promise<'forbidden' | AdminLog> {
  if (!isAdmin(account)) return 'forbidden';
  const [found, persons] = await Promise.all([loadRows(filter), loadPersons()]);
  const rows = found.slice(0, adminLogPageSize);
  const links = await linksOf(rows);
  return {
    entries: rows.map((row) => {
      const href = links.get(`${row.target_kind}:${row.target_id}`);
      return {
        id: row.id,
        at: row.created_at.toISOString(),
        actor: row.actor_name,
        action: row.action,
        summary: row.summary,
        // A deleted account is renamed in the log, but it has no link any more either.
        link: href ? { label: labelled({ id: row.target_id!, name: row.target_name ?? undefined }), href } : null,
      };
    }),
    next: found.length > adminLogPageSize ? rows.at(-1)!.id : null,
    persons,
  };
}
