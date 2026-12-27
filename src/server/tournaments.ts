// Tournaments. Every signed-in account reads them and signs itself up; leading them needs the right "Run tournaments".
// Changes run through changeTournament, which locks the tournament; teams live in tournament-teams.
import 'server-only';
import type { PoolClient } from 'pg';
import { parseVersion, type VersionConflict } from '@/domain/edit-version';
import { isEntityId } from '@/domain/entity-id';
import { timedRoundKeys } from '@/domain/tournament-groups';
import type { Scoring } from '@/domain/tournament-leaderboard';
import {
  admissionProblem, canCancel, canCloseRegistration, canDelete, canManageTournaments, canRemoveEntries,
  maximumIsBelowEntries, normalizeTournamentInput, registrationProblem, tournamentDraft, withdrawalProblem,
  type EntryKind, type TournamentDraft, type TournamentInput, type TournamentData, type TournamentEntry, type TournamentFormat, type TournamentList,
  type TournamentPerson, type TournamentSummary,
} from '@/domain/tournaments';
import { recordAdminEvent } from './admin-events';
import { getDatabasePool } from './database';
import { publishToAll } from './realtime/hub';
import {
  changeTournament, finishedSql, hasAttempts, isActiveAccount, isParticipating, reportRecipientSql, tournamentsChanged,
  type TournamentRejection,
} from './tournament-change';
import { readBracket, roundBeforeStart } from './tournament-bracket';
import { readAttempts } from './tournament-leaderboard';
import { readTeams } from './tournament-teams';

export type { TournamentRejection };

type Actor = Parameters<typeof canManageTournaments>[0] & { id: string };
type Fields = Parameters<typeof normalizeTournamentInput>[0];

// Open invitations of a team tournament stop counting when it closes, is cancelled or deleted, so every bell reloads.
const invitationsMayHaveChanged = () => publishToAll('notifications:changed', {});

export type TournamentRow = {
  id: string; title: string; format: TournamentFormat; startsAt: Date; registrationClosesAt: Date;
  cancelledAt: Date | null; maxParticipants: number | null; entryCount: number; joined: boolean;
  scoring: Scoring | null; attemptLimit: number | null;
  location: string | null; gameMode: string | null; rules: string;
  entryKind: EntryKind; teamSize: number | null; substitutes: number | null;
  startedAt: Date | null; finished: boolean; thirdPlace: boolean; drawnEntries: number | null;
  groupCount: number | null; advancing: number | null; knockoutStartedAt: Date | null;
  version: number; roundTimesVersion: number;
};

// $1 is the reading account.
export const selectTournaments = `
  SELECT t.id::text AS id, t.title, t.format, t.starts_at AS "startsAt",
    t.registration_closes_at AS "registrationClosesAt", t.cancelled_at AS "cancelledAt",
    t.max_participants AS "maxParticipants", t.location, t.game_mode AS "gameMode", t.rules,
    t.entry_kind AS "entryKind", t.team_size AS "teamSize", t.substitutes,
    t.started_at AS "startedAt", ${finishedSql('t')} AS finished, t.third_place AS "thirdPlace",
    t.drawn_entries AS "drawnEntries", t.group_count AS "groupCount", t.advancing,
    t.knockout_started_at AS "knockoutStartedAt", t.scoring, t.attempt_limit AS "attemptLimit",
    t.version, t.round_times_version AS "roundTimesVersion",
    (SELECT count(*)::int FROM tournament_entries e WHERE e.tournament_id = t.id) AS "entryCount",
    (EXISTS (SELECT 1 FROM tournament_entries e WHERE e.tournament_id = t.id AND e.account_id = $1)
      OR EXISTS (SELECT 1 FROM tournament_team_members m WHERE m.tournament_id = t.id AND m.account_id = $1)) AS joined
  FROM tournaments t`;

export const summaryOf = (row: TournamentRow): TournamentSummary => ({
  id: row.id, title: row.title, format: row.format, entryKind: row.entryKind, maxParticipants: row.maxParticipants,
  entryCount: row.entryCount, joined: row.joined,
  startsAt: row.startsAt.toISOString(),
  registrationClosesAt: row.registrationClosesAt.toISOString(),
  cancelledAt: row.cancelledAt?.toISOString() ?? null,
  startedAt: row.startedAt?.toISOString() ?? null,
  finished: row.finished,
});

export async function listTournaments(account: Actor): Promise<TournamentList> {
  const { rows } = await getDatabasePool().query<TournamentRow>(`${selectTournaments} ORDER BY t.starts_at, t.id`, [account.id]);
  return { now: new Date().toISOString(), canManage: canManageTournaments(account), tournaments: rows.map(summaryOf) };
}

const personColumns = `a.id::text AS "accountId", a.nickname, a.first_name AS "firstName", a.last_name AS "lastName", a.seat`;

export async function readTournament(account: Actor, id: string): Promise<TournamentData | null> {
  if (!isEntityId(id)) return null;
  const pool = getDatabasePool();
  const { rows: [row] } = await pool.query<TournamentRow>(`${selectTournaments} WHERE t.id = $2`, [account.id, id]);
  if (!row) return null;
  const canManage = canManageTournaments(account);
  // The reads do not depend on each other, except the candidates, which only captains and leaders get.
  const [{ soloEntries, ...bracket }, { teams, myInvitations }, attempts] = await Promise.all([
    readBracket(account, id, canManage, row.drawnEntries, row.startedAt !== null),
    // Only team tournaments can have teams (tournament_teams_tournament_id_entry_kind_fkey).
    row.entryKind === 'team' ? readTeams(account, id, canManage) : Promise.resolve({ teams: [], myInvitations: [] }),
    row.format === 'leaderboard' ? readAttempts(id) : Promise.resolve([]),
  ]);
  const entries: TournamentEntry[] = soloEntries;
  const picksPeople = canManage || teams.some((team) => team.captainId === account.id);
  const candidates = picksPeople
    ? (await pool.query<TournamentPerson>(
      `SELECT ${personColumns} FROM accounts a
       WHERE a.status = 'active'
         AND NOT EXISTS (SELECT 1 FROM tournament_entries e WHERE e.tournament_id = $1 AND e.account_id = a.id)
         AND NOT EXISTS (SELECT 1 FROM tournament_team_members m WHERE m.tournament_id = $1 AND m.account_id = a.id)
       ORDER BY lower(a.nickname)`,
      [id],
    )).rows
    : [];
  return {
    now: new Date().toISOString(),
    viewerId: account.id,
    canManage,
    tournament: {
      ...summaryOf(row),
      version: row.version, roundTimesVersion: row.roundTimesVersion,
      scoring: row.scoring, attemptLimit: row.attemptLimit, attempts,
      thirdPlace: row.thirdPlace, ...bracket,
      groupCount: row.groupCount, advancing: row.advancing,
      knockoutStartedAt: row.knockoutStartedAt?.toISOString() ?? null,
      teamSize: row.teamSize, substitutes: row.substitutes, teams, myInvitations,
      location: row.location, gameMode: row.gameMode, rules: row.rules,
      entries: canManage ? entries : entries.map((entry) => ({ ...entry, disabled: false })),
      candidates,
    },
  };
}

export async function createTournament(account: Actor, fields: Fields): Promise<TournamentRejection | { id: string }> {
  if (!canManageTournaments(account)) return 'forbidden';
  const input = normalizeTournamentInput(fields);
  if ('problem' in input) return input;
  const { rows: [created] } = await getDatabasePool().query<{ id: string }>(
    `INSERT INTO tournaments
       (title, format, max_participants, starts_at, registration_closes_at, location, game_mode, rules, created_by,
        entry_kind, team_size, substitutes, third_place, group_count, advancing, scoring, attempt_limit)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17) RETURNING id::text AS id`,
    [input.title, input.format, input.maxParticipants, input.startsAt, input.registrationClosesAt, input.location,
      input.gameMode, input.rules, account.id, input.entryKind, input.teamSize, input.substitutes, input.thirdPlace,
      input.groupCount, input.advancing, input.scoring, input.attemptLimit],
  );
  tournamentsChanged();
  return { id: created!.id };
}

const insertEntry = (client: PoolClient, tournamentId: string, accountId: string) => client.query(
  `INSERT INTO tournament_entries (tournament_id, entry_kind, account_id) VALUES ($1, 'solo', $2)`,
  [tournamentId, accountId],
);

type Outdated = { outdated: VersionConflict<TournamentDraft> };

// Why a form loaded at `version` must not be saved. One that already says what was sent, e.g. because the answer to an
// earlier save got lost, counts as saved. Call it with the tournament locked.
async function outdatedTournament(
  client: PoolClient, id: string, version: number, input: TournamentInput,
): Promise<Outdated | 'saved' | null> {
  const { rows: [row] } = await client.query<TournamentRow & { editedAt: Date | null; editedBy: string | null }>(
    `SELECT t.title, t.format, t.entry_kind AS "entryKind", t.max_participants AS "maxParticipants",
       t.starts_at AS "startsAt", t.registration_closes_at AS "registrationClosesAt", t.location,
       t.game_mode AS "gameMode", t.rules, t.team_size AS "teamSize", t.substitutes, t.third_place AS "thirdPlace",
       t.group_count AS "groupCount", t.advancing, t.scoring, t.attempt_limit AS "attemptLimit", t.version,
       t.edited_at AS "editedAt", a.nickname AS "editedBy"
     FROM tournaments t LEFT JOIN accounts a ON a.id = t.edited_by WHERE t.id = $1`, [id],
  );
  if (row!.version === version) return null;
  const current = tournamentDraft(row!);
  const sent = tournamentDraft(input);
  if (Object.entries(current).every(([key, value]) => sent[key as keyof TournamentDraft] === value)) return 'saved';
  return {
    outdated: { version: row!.version, changedBy: row!.editedBy, changedAt: row!.editedAt!.toISOString(), current },
  };
}

// Title, times, location, mode and rules stay editable, also after cancelling.
export async function updateTournament(
  account: Actor, id: string, loadedVersion: unknown, fields: Fields,
): Promise<TournamentRejection | Outdated | 'saved'> {
  if (!canManageTournaments(account)) return 'forbidden';
  const input = normalizeTournamentInput(fields);
  if ('problem' in input) return input;
  // Without the version there is nothing to compare with, and saving would overwrite blindly.
  const version = parseVersion(loadedVersion);
  if (version === null) return 'version-missing';
  let teams = false;
  const result = await changeTournament<Outdated>(id, async (client, tournament) => {
    // Answered before the rules below, which would judge choices made on the outdated tournament.
    const outdated = await outdatedTournament(client, id, version, input);
    if (outdated) return outdated;
    const { entryCount } = tournament;
    const kindChanges = input.entryKind !== tournament.entryKind || input.teamSize !== tournament.teamSize
      || input.substitutes !== tournament.substitutes;
    if (kindChanges) {
      const { rowCount } = await client.query(
        `SELECT 1 FROM tournament_entries WHERE tournament_id = $1
         UNION ALL SELECT 1 FROM tournament_teams WHERE tournament_id = $1 LIMIT 1`,
        [id],
      );
      if (rowCount) return 'kind-locked';
    }
    // The system and its settings are fixed from the start on.
    const started = tournament.startedAt !== null;
    const settingsChange = input.format !== tournament.format || input.groupCount !== tournament.groupCount
      || input.advancing !== tournament.advancing || input.maxParticipants !== tournament.maxParticipants
      || input.thirdPlace !== tournament.thirdPlace || input.scoring !== tournament.scoring
      || input.attemptLimit !== tournament.attemptLimit;
    if (started && settingsChange) return 'settings-locked';
    // A leaderboard with attempts has begun, so its start cannot move into the future.
    if (started && input.format === 'leaderboard' && input.startsAt > tournament.startsAt && input.startsAt > tournament.now) {
      return 'start-locked';
    }
    if (maximumIsBelowEntries({ entryCount, maxParticipants: input.maxParticipants })) return { entries: entryCount };
    // A later start must not overtake the announced rounds. Once cancelled or finished, they can no longer be
    // changed and do not hold the start back.
    if (input.startsAt > tournament.startsAt && tournament.state !== 'cancelled' && tournament.state !== 'finished') {
      const keys = timedRoundKeys(input, started ? entryCount : input.maxParticipants ?? 0);
      const overtaken = await roundBeforeStart(client, id, input.startsAt, keys);
      if (overtaken) return { roundBeforeStart: overtaken };
    }
    // A deadline that opens the registration again discards the draw, and so does another system.
    if (!started && (input.registrationClosesAt > tournament.now || input.format !== tournament.format)) {
      await client.query('UPDATE tournament_entries SET seed = NULL WHERE tournament_id = $1', [id]);
      await client.query('UPDATE tournaments SET drawn_entries = NULL WHERE id = $1', [id]);
    }
    await client.query(
      `UPDATE tournaments SET title = $2, format = $3, max_participants = $4, starts_at = $5,
         registration_closes_at = $6, location = $7, game_mode = $8, rules = $9, entry_kind = $10, team_size = $11,
         substitutes = $12, third_place = $13, group_count = $14, advancing = $15, scoring = $16, attempt_limit = $17,
         updated_at = CURRENT_TIMESTAMP, version = version + 1, edited_at = CURRENT_TIMESTAMP, edited_by = $18
       WHERE id = $1`,
      [id, input.title, input.format, input.maxParticipants, input.startsAt, input.registrationClosesAt,
        input.location, input.gameMode, input.rules, input.entryKind, input.teamSize, input.substitutes,
        input.thirdPlace, input.groupCount, input.advancing, input.scoring, input.attemptLimit, account.id],
    );
    teams = input.entryKind === 'team';
    return 'saved';
  });
  if (result === 'saved' && teams) invitationsMayHaveChanged();
  return result;
}

export async function closeRegistration(account: Actor, id: string): Promise<TournamentRejection | 'saved'> {
  if (!canManageTournaments(account)) return 'forbidden';
  let teams = false;
  const result = await changeTournament(id, async (client, { now, state, entryKind, format }) => {
    // A leaderboard takes registrations until it is closed as a whole.
    if (format === 'leaderboard') return 'wrong-kind';
    if (!canCloseRegistration(state)) return state === 'cancelled' ? 'cancelled' : 'closed';
    // An open registration has its deadline ahead, so "now" is never after the start.
    await client.query(
      `UPDATE tournaments SET registration_closes_at = $2, updated_at = CURRENT_TIMESTAMP, version = version + 1,
         edited_at = CURRENT_TIMESTAMP, edited_by = $3 WHERE id = $1`,
      [id, now, account.id],
    );
    teams = entryKind === 'team';
    return 'saved';
  });
  if (result === 'saved' && teams) invitationsMayHaveChanged();
  return result;
}

export async function cancelTournament(account: Actor, id: string): Promise<TournamentRejection | 'saved'> {
  if (!canManageTournaments(account)) return 'forbidden';
  let teams = false;
  const result = await changeTournament(id, async (client, { title, state, entryKind, notify }) => {
    if (!canCancel(state)) return state === 'finished' ? 'finished' : 'cancelled';
    // Open reports lapse, so they leave the bell of whoever they were waiting for.
    const { rows } = await client.query<{ accountId: string }>(
      `SELECT ${reportRecipientSql('m', 'r')}::text AS "accountId"
       FROM tournament_match_reports r JOIN tournament_matches m ON m.id = r.match_id
       WHERE m.tournament_id = $1 AND m.decided_at IS NULL`,
      [id],
    );
    for (const { accountId } of rows) notify(accountId);
    await client.query(
      'UPDATE tournaments SET cancelled_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = $1', [id],
    );
    await recordAdminEvent(client, account, { action: 'tournament.cancelled', target: { id, name: title } });
    teams = entryKind === 'team';
    return 'saved';
  });
  if (result === 'saved' && teams) invitationsMayHaveChanged();
  return result;
}

// Only before the start, together with its entries and teams.
export async function deleteTournament(account: Actor, id: string): Promise<TournamentRejection | 'saved'> {
  if (!canManageTournaments(account)) return 'forbidden';
  let teams = false;
  const result = await changeTournament(id, async (client, { title, startedAt, entryKind }) => {
    if (!canDelete(startedAt)) return 'started';
    await client.query('DELETE FROM tournaments WHERE id = $1', [id]);
    await recordAdminEvent(client, account, { action: 'tournament.deleted', target: { id, name: title } });
    teams = entryKind === 'team';
    return 'saved';
  });
  if (result === 'saved' && teams) invitationsMayHaveChanged();
  return result;
}

export function register(account: Actor, id: string): Promise<TournamentRejection | 'saved'> {
  return changeTournament(id, async (client, { registration, entryKind, ...occupancy }) => {
    if (entryKind !== 'solo') return 'wrong-kind';
    const problem = registrationProblem(registration, occupancy, await isParticipating(client, id, account.id));
    if (problem) return problem;
    await insertEntry(client, id, account.id);
    return 'saved';
  });
}

export function withdraw(account: Actor, id: string): Promise<TournamentRejection | 'saved'> {
  return changeTournament(id, async (client, { registration, entryKind }) => {
    if (entryKind !== 'solo') return 'wrong-kind';
    const problem = withdrawalProblem(registration, await isParticipating(client, id, account.id));
    if (problem) return problem;
    if (await hasAttempts(client, { accountId: account.id }, id)) return 'has-attempts';
    await client.query('DELETE FROM tournament_entries WHERE tournament_id = $1 AND account_id = $2', [id, account.id]);
    return 'saved';
  });
}

export async function admitParticipant(
  account: Actor, id: string, accountId: unknown,
): Promise<TournamentRejection | 'saved'> {
  if (!canManageTournaments(account)) return 'forbidden';
  if (typeof accountId !== 'string' || !isEntityId(accountId)) return 'unknown-account';
  return changeTournament(id, async (client, { registration, entryKind, ...occupancy }) => {
    if (entryKind !== 'solo') return 'wrong-kind';
    if (!await isActiveAccount(client, accountId)) return 'unknown-account';
    const problem = admissionProblem(registration, occupancy, await isParticipating(client, id, accountId));
    if (problem) return problem;
    await insertEntry(client, id, accountId);
    return 'saved';
  });
}

export async function removeEntry(account: Actor, id: string, entryId: unknown): Promise<TournamentRejection | 'saved'> {
  if (!canManageTournaments(account)) return 'forbidden';
  if (typeof entryId !== 'string' || !isEntityId(entryId)) return 'not-registered';
  return changeTournament(id, async (client, { state, registration, entryKind }) => {
    // A team leaves by being dissolved.
    if (entryKind !== 'solo') return 'wrong-kind';
    if (!canRemoveEntries(registration)) {
      return state === 'cancelled' || state === 'finished' ? state : 'started';
    }
    const { rowCount } = await client.query(
      'DELETE FROM tournament_entries WHERE tournament_id = $1 AND id = $2', [id, entryId],
    );
    return rowCount ? 'saved' : 'not-registered';
  });
}
