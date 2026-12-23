import 'server-only';
import type { PoolClient } from 'pg';
import { isEntityId } from '@/domain/entity-id';
import type { GroupViewer } from '@/domain/audience';
import {
  isPollEnded, normalizePollInput, normalizeVote, pollEndInPast, samePollContent, showsResult,
  type PollFields, type PollForEditor, type PollProblem, type PollView,
} from '@/domain/polls';
import { toBerlinLocalInput } from '@/domain/schedule';
import type { Language } from '@/domain/i18n/languages';
import type { ScreenPoll } from '@/domain/screen';
import { formatExactTime } from '@/domain/time-format';
import { publicAnnouncementSql, visibleAnnouncementSql } from './announcement-access';
import { getDatabasePool, inTransaction } from './database';
import { isFeatureEnabled } from './features';
import { publishToAll } from './realtime/hub';

export type PollSaveProblem = PollProblem | 'poll-locked';

// What the editor form says about the poll: nothing (unchanged), take it away or save these fields.
export type PollForm = { remove: true } | { remove: false; fields: PollFields };
export type PollChange = { remove: true } | { remove: false; input: Exclude<ReturnType<typeof normalizePollInput>, PollProblem> };

// Thrown inside the transaction of an announcement so that the announcement is not saved without its poll.
export class PollRejected extends Error {
  constructor(readonly problem: PollSaveProblem) {
    super(problem);
  }
}

// The problem, or the change to apply (null: leave the poll as it is). While the feature is off the poll is not touched.
export async function readPollChange(form: PollForm | undefined): Promise<PollChange | PollSaveProblem | null> {
  if (!form || !await isFeatureEnabled('polls')) return null;
  if (form.remove) return { remove: true };
  const input = normalizePollInput(form.fields);
  return typeof input === 'string' ? input : { remove: false, input };
}

// Runs in the transaction of the announcement. The poll row is locked first: voting takes a share lock on it before it
// writes a vote (in a statement of its own, checking the end and the choice at the locked state), so no vote can slip in
// between the count below and the replacing of the answers.
export async function applyPollChange(client: PoolClient, announcementId: string, change: PollChange, now = new Date()): Promise<void> {
  const { rows: [locked] } = await client.query<{ question: string; multiple: boolean; endsAt: Date | null }>(
    `SELECT question, multiple_choice AS multiple, ends_at AS "endsAt"
     FROM announcement_polls WHERE announcement_id = $1 FOR UPDATE`, [announcementId],
  );
  // The votes are counted in a statement of their own: under READ COMMITTED it takes its snapshot only after the lock
  // was granted, so a vote written by whoever held the lock is seen. In one statement with the lock it would not be.
  const votes = locked ? (await client.query<{ votes: number }>(
    'SELECT count(*)::int AS votes FROM announcement_poll_votes WHERE announcement_id = $1', [announcementId],
  )).rows[0]!.votes : 0;
  const stored = locked && { ...locked, votes };
  if (change.remove) {
    if (!stored) return;
    if (stored.votes > 0) throw new PollRejected('poll-locked');
    await client.query('DELETE FROM announcement_polls WHERE announcement_id = $1', [announcementId]);
    return;
  }
  const { input } = change;
  if (pollEndInPast(input.endsAt, stored?.endsAt ?? null, now)) throw new PollRejected('poll-end-past');
  if (stored && stored.votes > 0) {
    const { rows } = await client.query<{ label: string }>(
      'SELECT label FROM announcement_poll_options WHERE announcement_id = $1 ORDER BY position', [announcementId],
    );
    const same = samePollContent(input, { question: stored.question, multiple: stored.multiple, options: rows.map((row) => row.label) });
    if (!same) throw new PollRejected('poll-locked');
    await client.query('UPDATE announcement_polls SET ends_at = $2, updated_at = CURRENT_TIMESTAMP WHERE announcement_id = $1', [announcementId, input.endsAt]);
    return;
  }
  await client.query(
    `INSERT INTO announcement_polls (announcement_id, question, multiple_choice, ends_at) VALUES ($1, $2, $3, $4)
     ON CONFLICT (announcement_id) DO UPDATE
       SET question = $2, multiple_choice = $3, ends_at = $4, updated_at = CURRENT_TIMESTAMP`,
    [announcementId, input.question, input.multiple, input.endsAt],
  );
  await client.query('DELETE FROM announcement_poll_options WHERE announcement_id = $1', [announcementId]);
  await client.query(
    `INSERT INTO announcement_poll_options (announcement_id, position, label)
     SELECT $1, ordinality - 1, label FROM unnest($2::text[]) WITH ORDINALITY AS o(label, ordinality)`,
    [announcementId, input.options],
  );
}

// The editor's view of the poll, or null without one. The caller has checked that the viewer may edit the announcement.
async function readPollForEditor(announcementId: string, now = new Date()): Promise<PollForEditor | null> {
  if (!isEntityId(announcementId)) return null;
  const { rows: [poll] } = await getDatabasePool().query<{
    question: string; multiple: boolean; endsAt: Date | null; locked: boolean; options: string[];
  }>(
    `SELECT p.question, p.multiple_choice AS multiple, p.ends_at AS "endsAt",
            EXISTS (SELECT 1 FROM announcement_poll_votes v WHERE v.announcement_id = p.announcement_id) AS locked,
            ARRAY(SELECT label FROM announcement_poll_options o WHERE o.announcement_id = p.announcement_id ORDER BY o.position) AS options
     FROM announcement_polls p WHERE p.announcement_id = $1`, [announcementId],
  );
  if (!poll) return null;
  return {
    question: poll.question, options: poll.options, multiple: poll.multiple, locked: poll.locked,
    endsAt: poll.endsAt ? toBerlinLocalInput(poll.endsAt) : null, ended: isPollEnded(poll.endsAt, now),
  };
}

// What the editor of an announcement gets: its poll (null for a new announcement or one without), or nothing while polls
// are switched off, which hides the section.
export async function pollSectionForEditor(announcementId: string | null): Promise<{ current: PollForEditor | null } | undefined> {
  if (!await isFeatureEnabled('polls')) return undefined;
  return { current: announcementId ? await readPollForEditor(announcementId) : null };
}

type Voter = GroupViewer;

type PollRow = { question: string; multiple: boolean; endsAt: Date | null; withdrawn: boolean; voters: number };

// Whoever sees the announcement sees its poll, as a voter does: counts and the own choice, never who voted. Null for
// an announcement without a poll or one the viewer may not see. The caller checks the feature switches.
export async function readPollView(viewer: Voter, announcementId: string, now = new Date()): Promise<PollView | null> {
  if (!isEntityId(announcementId)) return null;
  const params: unknown[] = [announcementId];
  const { rows: [poll] } = await getDatabasePool().query<PollRow>(
    `SELECT p.question, p.multiple_choice AS multiple, p.ends_at AS "endsAt", n.withdrawn_at IS NOT NULL AS withdrawn,
            (SELECT count(DISTINCT v.account_id)::int FROM announcement_poll_votes v WHERE v.announcement_id = p.announcement_id) AS voters
     FROM announcement_polls p JOIN announcements n ON n.id = p.announcement_id
     WHERE p.announcement_id = $1 AND ${visibleAnnouncementSql(viewer, 'n', params)}`, params,
  );
  if (!poll) return null;
  const { rows } = await getDatabasePool().query<{ id: string; label: string; votes: number; own: boolean }>(
    `SELECT o.id::text AS id, o.label, count(v.account_id)::int AS votes, COALESCE(bool_or(v.account_id = $2::bigint), false) AS own
     FROM announcement_poll_options o LEFT JOIN announcement_poll_votes v ON v.option_id = o.id
     WHERE o.announcement_id = $1 GROUP BY o.id ORDER BY o.position`, [announcementId, String(viewer.id)],
  );
  const ended = poll.withdrawn || isPollEnded(poll.endsAt, now);
  const visible = showsResult(ended, rows.some((row) => row.own));
  return {
    question: poll.question, multiple: poll.multiple, ended, endsAt: poll.endsAt?.toISOString() ?? null,
    options: rows.map((row) => ({ id: row.id, label: row.label, votes: visible ? row.votes : null, own: row.own })),
    voters: visible ? poll.voters : null,
  };
}

// The open polls of the newest announcements that are addressed to everyone, for the projector. No votes per
// answer are read, so no interim result can get there.
export async function listScreenPolls(language: Language, limit: number): Promise<ScreenPoll[]> {
  const { rows } = await getDatabasePool().query<Omit<ScreenPoll, 'endsLabel'> & { endsAt: Date | null }>(
    `SELECT n.id::text AS id, p.question, p.ends_at AS "endsAt",
            ARRAY(SELECT label FROM announcement_poll_options o WHERE o.announcement_id = p.announcement_id ORDER BY o.position) AS options,
            (SELECT count(DISTINCT v.account_id)::int FROM announcement_poll_votes v WHERE v.announcement_id = p.announcement_id) AS voters
     FROM announcement_polls p JOIN announcements n ON n.id = p.announcement_id
     WHERE n.withdrawn_at IS NULL AND (p.ends_at IS NULL OR p.ends_at > CURRENT_TIMESTAMP) AND ${publicAnnouncementSql('n')}
     ORDER BY n.created_at DESC, n.id DESC LIMIT $1`, [limit],
  );
  return rows.map(({ endsAt, ...poll }) => ({ ...poll, endsLabel: endsAt && formatExactTime(language, endsAt) }));
}

export type VoteResult = PollView | 'not-found' | 'ended' | 'invalid';

// Replaces the vote of the account: the chosen answers are all it has afterwards. The poll row is held with a share lock
// while the vote is written, so closing the poll or replacing its answers (which lock it exclusively) cannot slip in
// between. The end and the answers are read at that locked state. One account's votes are serialised, so two tabs of one
// person cannot add up to more answers than the poll allows.
export async function castVote(voter: Voter, announcementId: string, chosen: readonly unknown[]): Promise<VoteResult> {
  if (!isEntityId(announcementId)) return 'not-found';
  const outcome = await inTransaction(async (client): Promise<'not-found' | 'ended' | 'invalid' | 'voted'> => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('leetnet.poll-vote'), hashtext($1))", [`${announcementId}:${voter.id}`]);
    const params: unknown[] = [announcementId];
    const { rows: [poll] } = await client.query<{ multiple: boolean; ended: boolean }>(
      `SELECT p.multiple_choice AS multiple, (n.withdrawn_at IS NOT NULL OR (p.ends_at IS NOT NULL AND p.ends_at <= clock_timestamp())) AS ended
       FROM announcement_polls p JOIN announcements n ON n.id = p.announcement_id
       WHERE p.announcement_id = $1 AND ${visibleAnnouncementSql(voter, 'n', params)} FOR SHARE OF p`, params,
    );
    if (!poll) return 'not-found';
    if (poll.ended) return 'ended';
    const { rows: answers } = await client.query<{ id: string }>(
      'SELECT id::text AS id FROM announcement_poll_options WHERE announcement_id = $1', [announcementId],
    );
    const ids = normalizeVote(chosen, answers.map((answer) => answer.id), poll.multiple);
    if (typeof ids === 'string') return 'invalid';
    await client.query('DELETE FROM announcement_poll_votes WHERE announcement_id = $1 AND account_id = $2', [announcementId, String(voter.id)]);
    await client.query(
      'INSERT INTO announcement_poll_votes (announcement_id, option_id, account_id) SELECT $1, unnest($2::bigint[]), $3',
      [announcementId, ids, String(voter.id)],
    );
    return 'voted';
  });
  if (outcome !== 'voted') return outcome;
  // Open polls load the result again. The signal says nothing about the votes.
  publishToAll('polls:changed', {});
  return await readPollView(voter, announcementId) ?? 'not-found';
}
