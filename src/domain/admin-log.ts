// What the log view asks for: the filters of docs/features.md, read from the query of a request.
import { adminEventKinds } from './admin-events';
import { parseBerlinLocalTime, toBerlinLocalInput } from './schedule';

export const adminLogPageSize = 50;

// The person of an entry: an account, a deleted account by its last nickname, or nobody (command line, automatic backup).
export type LogPerson = { kind: 'account'; id: string } | { kind: 'deleted'; name: string } | { kind: 'none' };

export const logPersonValue = (person: LogPerson) =>
  person.kind === 'account' ? `id:${person.id}` : person.kind === 'deleted' ? `name:${person.name}` : 'none';

function readPerson(value: string): LogPerson | null {
  if (value === 'none') return { kind: 'none' };
  if (/^id:\d{1,18}$/.test(value)) return { kind: 'account', id: value.slice(3) };
  return value.startsWith('name:') && value.length > 5 ? { kind: 'deleted', name: value.slice(5) } : null;
}

export type LogFilter = {
  person: LogPerson | null;
  kind: string | null;
  from: Date | null;
  // Exclusive: the minute after the chosen one.
  until: Date | null;
  search: string | null;
  // Only entries older than this one.
  before: string | null;
};

// An unknown or malformed value filters nothing, like an empty field.
export function readLogFilter(query: URLSearchParams): LogFilter {
  const value = (name: string) => (query.get(name) ?? '').replaceAll('\0', '');
  const to = parseBerlinLocalTime(value('to'));
  const before = value('before');
  return {
    person: readPerson(value('person')),
    kind: adminEventKinds.includes(value('kind')) ? value('kind') : null,
    from: parseBerlinLocalTime(value('from')),
    until: to && new Date(to.getTime() + 60_000),
    search: value('search').trim().slice(0, 100) || null,
    before: /^\d{1,18}$/.test(before) ? before : null,
  };
}

// "2026-12-27 18:30:05", the wall clock of the event, the same in every language like the rest of the log.
export const formatLogTime = (time: Date) =>
  `${toBerlinLocalInput(time).replace('T', ' ')}:${String(time.getUTCSeconds()).padStart(2, '0')}`;

export type LogEntry = {
  id: string;
  at: string;
  actor: string | null;
  action: string;
  summary: string;
  // The part of the summary that names a target which still exists, and where it leads.
  link: { label: string; href: string } | null;
};
