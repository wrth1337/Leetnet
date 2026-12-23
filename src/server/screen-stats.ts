// The totals of the projector view. Counted at most once a minute, however many projectors are open; only
// numbers leave this module.
import 'server-only';
import type { ScreenCounts } from '@/domain/screen';
import { getDatabasePool } from './database';

const maxAgeMs = 60_000;
// On globalThis like the pool: Next.js bundles pages and route handlers apart.
const key = Symbol.for('leetnet.screen.counts');
const registry = globalThis as typeof globalThis & { [key]?: { at: number; counts: Promise<ScreenCounts> } };

async function count(): Promise<ScreenCounts> {
  const { rows } = await getDatabasePool().query<{ messages: string; participants: string; files: string; bytes: string }>(`
    SELECT (SELECT count(*) FROM chat_messages WHERE removed_at IS NULL) AS messages,
      (SELECT count(*) FROM accounts
       WHERE status = 'active' AND id IS DISTINCT FROM (SELECT initial_admin_id FROM installation)) AS participants,
      (SELECT count(*) FROM files) AS files,
      (SELECT coalesce(sum(size_bytes), 0) FROM files) AS bytes`);
  const row = rows[0]!;
  return {
    messages: Number(row.messages), participants: Number(row.participants),
    files: { count: Number(row.files), bytes: Number(row.bytes) },
  };
}

export function readScreenCounts(now = Date.now()): Promise<ScreenCounts> {
  const cached = registry[key];
  if (cached && now - cached.at < maxAgeMs) return cached.counts;
  const entry = { at: now, counts: count() };
  registry[key] = entry;
  // A failed count is not kept.
  entry.counts.catch(() => { if (registry[key] === entry) delete registry[key]; });
  return entry.counts;
}
