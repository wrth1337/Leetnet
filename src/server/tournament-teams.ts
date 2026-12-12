// Teams and invitations of a team tournament. Anyone signed in founds and joins teams; the captain runs their team
// until the registration deadline, and leaders step in afterwards. Who may do what is decided in domain/tournament-teams.
import 'server-only';
import type { PoolClient } from 'pg';
import { isEntityId } from '@/domain/entity-id';
import {
  admitMemberProblem, captainActionProblem, dissolveProblem, foundProblem, inviteProblem, isComplete, joinProblem,
  leaveProblem, normalizeTeamName, teamChangeProblem, type TeamRules,
} from '@/domain/tournament-teams';
import { canManageTournaments, hasStarted, type TeamInvitation, type TournamentPerson, type TournamentTeam } from '@/domain/tournaments';
import { getDatabasePool, utcTimestamp } from './database';
import {
  changeTournament, hasAttempts, isActiveAccount, isParticipating, openRegistrationSql, type Locked, type TournamentRejection,
} from './tournament-change';

type Actor = Parameters<typeof canManageTournaments>[0] & { id: string };
type Result = Promise<TournamentRejection | 'saved'>;

type Invitation = TournamentPerson & { inviterId: string; inviter: string; unread: boolean; createdAt: string };

// The teams of a tournament as `viewer` may see them, and the invitations addressed to them. One query: each team
// carries its members and open invitations.
export async function readTeams(
  viewer: { id: string }, tournamentId: string, canManage: boolean,
): Promise<{ teams: TournamentTeam[]; myInvitations: TeamInvitation[] }> {
  const { rows: teams } = await getDatabasePool().query<
    Omit<TournamentTeam, 'members' | 'invited'> & { members: (TournamentTeam['members'][number])[]; invitations: Invitation[] }
  >(
    `SELECT t.id::text AS id, t.name, t.open, t.captain_id::text AS "captainId",
       coalesce((
         SELECT json_agg(json_build_object('accountId', a.id::text, 'nickname', a.nickname, 'firstName', a.first_name,
           'lastName', a.last_name, 'seat', a.seat, 'disabled', a.status = 'disabled') ORDER BY m.joined_at, m.account_id)
         FROM tournament_team_members m JOIN accounts a ON a.id = m.account_id WHERE m.team_id = t.id), '[]') AS members,
       coalesce((
         SELECT json_agg(json_build_object('accountId', a.id::text, 'nickname', a.nickname, 'firstName', a.first_name,
           'lastName', a.last_name, 'seat', a.seat, 'inviterId', b.id::text, 'inviter', b.nickname,
           'unread', i.read_at IS NULL, 'createdAt', ${utcTimestamp('i.created_at')}) ORDER BY i.created_at, i.account_id)
         FROM tournament_team_invitations i
         JOIN accounts a ON a.id = i.account_id
         JOIN accounts b ON b.id = i.invited_by
         WHERE i.team_id = t.id AND ${openRegistrationSql('tournament')}), '[]') AS invitations
     FROM tournament_teams t JOIN tournaments tournament ON tournament.id = t.tournament_id
     WHERE t.tournament_id = $1 ORDER BY t.created_at, t.id`,
    [tournamentId],
  );
  const mine = teams.flatMap((team) => team.invitations
    .filter((invitation) => invitation.accountId === viewer.id)
    .map((invitation) => ({ team, invitation })))
    // As the invitations were made, whichever team they come from.
    .sort((a, b) => a.invitation.createdAt.localeCompare(b.invitation.createdAt));
  return {
    teams: teams.map(({ invitations, members, ...team }) => ({
      ...team,
      members: members.map((member) => ({ ...member, disabled: canManage && member.disabled })),
      invited: canManage || team.captainId === viewer.id
        ? invitations.map(({ accountId, nickname, firstName, lastName, seat }) => ({ accountId, nickname, firstName, lastName, seat }))
        : [],
    })),
    myInvitations: mine.map(({ team, invitation }) => ({
      teamId: team.id, teamName: team.name, inviterId: invitation.inviterId, inviter: invitation.inviter,
      unread: invitation.unread,
    })),
  };
}

type Team = { id: string; captainId: string; open: boolean; memberIds: string[] };

// Read under the lock of the tournament, which every change of its teams takes.
async function loadTeam(client: PoolClient, tournamentId: string, teamId: unknown): Promise<Team | null> {
  if (!isEntityId(teamId)) return null;
  const { rows: [team] } = await client.query<Team>(
    `SELECT t.id::text AS id, t.captain_id::text AS "captainId", t.open,
       ARRAY(SELECT m.account_id::text FROM tournament_team_members m WHERE m.team_id = t.id) AS "memberIds"
     FROM tournament_teams t WHERE t.tournament_id = $1 AND t.id = $2`,
    [tournamentId, teamId],
  );
  return team ?? null;
}

type TeamTournament = Locked & TeamRules;

const captainProblem = (account: Actor, tournament: Locked, team: Team) =>
  captainActionProblem(tournament.state, team.captainId === account.id);

// A change of a team tournament; one of single accounts has no teams.
const changeTeams = (id: string, work: (client: PoolClient, tournament: TeamTournament) => Result): Result =>
  changeTournament(id, async (client, tournament) => {
    const { teamSize, substitutes } = tournament;
    if (teamSize === null || substitutes === null) return 'wrong-kind';
    // The rules of teams go by the registration: a running leaderboard still takes teams and members.
    return work(client, { ...tournament, state: tournament.registration, teamSize, substitutes });
  });

const changeTeam = (
  id: string, teamId: unknown, work: (client: PoolClient, tournament: TeamTournament, team: Team) => Result,
): Result => changeTeams(id, async (client, tournament) => {
  const team = await loadTeam(client, id, teamId);
  return team ? work(client, tournament, team) : 'team-gone';
});

// Gives the team its place once it has enough players and takes it away when it no longer has. From the start on
// the places are fixed.
async function settlePlace(client: PoolClient, tournament: TeamTournament, tournamentId: string, teamId: string) {
  if (hasStarted(tournament.state)) return;
  const { teamSize } = tournament;
  const { rows: [count] } = await client.query<{ members: number }>(
    'SELECT count(*)::int AS members FROM tournament_team_members WHERE team_id = $1', [teamId],
  );
  if (isComplete(count!.members, teamSize)) {
    await client.query(
      `INSERT INTO tournament_entries (tournament_id, entry_kind, team_id) VALUES ($1, 'team', $2)
       ON CONFLICT (team_id) DO NOTHING`,
      [tournamentId, teamId],
    );
  } else if (!await hasAttempts(client, { teamId }, tournamentId)) {
    // A team with attempts keeps its place, so they are not lost with it.
    await client.query('DELETE FROM tournament_entries WHERE team_id = $1', [teamId]);
  }
}

// Whoever joins or founds a team loses their other invitations of this tournament.
async function addMember(
  client: PoolClient, tournament: TeamTournament, tournamentId: string, teamId: string, accountId: string,
) {
  await client.query(
    'INSERT INTO tournament_team_members (team_id, tournament_id, account_id) VALUES ($1, $2, $3)',
    [teamId, tournamentId, accountId],
  );
  await client.query(
    'DELETE FROM tournament_team_invitations WHERE tournament_id = $1 AND account_id = $2', [tournamentId, accountId],
  );
  tournament.notify(accountId);
  await settlePlace(client, tournament, tournamentId, teamId);
}

async function removeFromTeam(
  client: PoolClient, tournament: TeamTournament, tournamentId: string, teamId: string, accountId: string,
) {
  await client.query('DELETE FROM tournament_team_members WHERE team_id = $1 AND account_id = $2', [teamId, accountId]);
  await settlePlace(client, tournament, tournamentId, teamId);
}

export function foundTeam(account: Actor, id: string, rawName: unknown, open: boolean): Result {
  const name = normalizeTeamName(rawName);
  return changeTeams(id, async (client, tournament) => {
    const problem = foundProblem(tournament.state, await isParticipating(client, id, account.id));
    if (problem) return problem;
    if (!name) return 'team-name';
    const { rowCount } = await client.query(
      'SELECT 1 FROM tournament_teams WHERE tournament_id = $1 AND lower(name) = lower($2)', [id, name],
    );
    if (rowCount) return 'name-taken';
    const { rows: [team] } = await client.query<{ id: string }>(
      `INSERT INTO tournament_teams (tournament_id, name, open, captain_id) VALUES ($1, $2, $3, $4)
       RETURNING id::text AS id`,
      [id, name, open, account.id],
    );
    await addMember(client, tournament, id, team!.id, account.id);
    return 'saved';
  });
}

async function hasInvitation(client: PoolClient, teamId: string, accountId: string) {
  const { rowCount } = await client.query(
    'SELECT 1 FROM tournament_team_invitations WHERE team_id = $1 AND account_id = $2', [teamId, accountId],
  );
  return rowCount === 1;
}

async function enter(client: PoolClient, tournament: TeamTournament, id: string, team: Team, accountId: string) {
  const problem = joinProblem(
    tournament.state, tournament, { memberCount: team.memberIds.length, open: team.open }, tournament,
    await isParticipating(client, id, accountId), await hasInvitation(client, team.id, accountId),
  );
  if (problem) return problem;
  await addMember(client, tournament, id, team.id, accountId);
  return 'saved' as const;
}

export const joinTeam = (account: Actor, id: string, teamId: unknown): Result =>
  changeTeam(id, teamId, (client, tournament, team) => enter(client, tournament, id, team, account.id));

// Like joining, but only as long as the invitation still stands.
export const acceptInvitation = (account: Actor, id: string, teamId: unknown): Result =>
  changeTeams(id, async (client, tournament) => {
    const team = await loadTeam(client, id, teamId);
    if (!team || !await hasInvitation(client, team.id, account.id)) return 'invitation-gone';
    return enter(client, tournament, id, team, account.id);
  });

async function deleteInvitation(client: PoolClient, tournament: Locked, teamId: string, accountId: string): Result {
  const { rowCount } = await client.query(
    'DELETE FROM tournament_team_invitations WHERE team_id = $1 AND account_id = $2', [teamId, accountId],
  );
  if (!rowCount) return 'invitation-gone';
  tournament.notify(accountId);
  return 'saved';
}

export const declineInvitation = (account: Actor, id: string, teamId: unknown): Result =>
  changeTeam(id, teamId, (client, tournament, team) => deleteInvitation(client, tournament, team.id, account.id));

export const invite = (account: Actor, id: string, teamId: unknown, accountId: unknown): Result =>
  changeTeam(id, teamId, async (client, tournament, team) => {
    const refused = captainProblem(account, tournament, team);
    if (refused) return refused;
    if (!isEntityId(accountId) || !await isActiveAccount(client, accountId as string)) return 'unknown-account';
    const invitee = accountId as string;
    const { rows: [count] } = await client.query<{ invitations: number }>(
      'SELECT count(*)::int AS invitations FROM tournament_team_invitations WHERE team_id = $1', [team.id],
    );
    const problem = inviteProblem(tournament, team.memberIds.length, count!.invitations, {
      participating: await isParticipating(client, id, invitee),
      invited: await hasInvitation(client, team.id, invitee),
    });
    if (problem) return problem;
    await client.query(
      `INSERT INTO tournament_team_invitations (team_id, tournament_id, account_id, invited_by)
       VALUES ($1, $2, $3, $4)`,
      [team.id, id, invitee, account.id],
    );
    tournament.notify(invitee);
    return 'saved';
  });

export const withdrawInvitation = (account: Actor, id: string, teamId: unknown, accountId: unknown): Result =>
  changeTeam(id, teamId, async (client, tournament, team) => {
    const problem = captainProblem(account, tournament, team);
    if (problem) return problem;
    if (!isEntityId(accountId)) return 'invitation-gone';
    return deleteInvitation(client, tournament, team.id, accountId as string);
  });

export const setTeamOpen = (account: Actor, id: string, teamId: unknown, open: boolean): Result =>
  changeTeam(id, teamId, async (client, tournament, team) => {
    const problem = captainProblem(account, tournament, team);
    if (problem) return problem;
    await client.query('UPDATE tournament_teams SET open = $2 WHERE id = $1', [team.id, open]);
    return 'saved';
  });

export const leaveTeam = (account: Actor, id: string, teamId: unknown): Result =>
  changeTeam(id, teamId, async (client, tournament, team) => {
    const problem = leaveProblem(tournament.state, team.memberIds.includes(account.id), team.captainId === account.id);
    if (problem) return problem;
    if (await hasAttempts(client, { teamId: team.id }, id)) return 'has-attempts';
    await removeFromTeam(client, tournament, id, team.id, account.id);
    return 'saved';
  });

async function holdsPlace(client: PoolClient, teamId: string) {
  const { rowCount } = await client.query('SELECT 1 FROM tournament_entries WHERE team_id = $1', [teamId]);
  return rowCount === 1;
}

const rightsProblem = (account: Actor, tournament: Locked, team: Team) => teamChangeProblem(
  tournament.state, { captain: team.captainId === account.id, leader: canManageTournaments(account) },
);

export const removeMember = (account: Actor, id: string, teamId: unknown, accountId: unknown): Result =>
  changeTeam(id, teamId, async (client, tournament, team) => {
    const problem = rightsProblem(account, tournament, team);
    if (problem) return problem;
    if (typeof accountId !== 'string' || !team.memberIds.includes(accountId)) return 'not-member';
    if (accountId === team.captainId) return 'is-captain';
    if (!canManageTournaments(account) && await hasAttempts(client, { teamId: team.id }, id)) return 'has-attempts';
    await removeFromTeam(client, tournament, id, team.id, accountId);
    return 'saved';
  });

export const transferCaptain = (account: Actor, id: string, teamId: unknown, accountId: unknown): Result =>
  changeTeam(id, teamId, async (client, tournament, team) => {
    const problem = rightsProblem(account, tournament, team);
    if (problem) return problem;
    if (typeof accountId !== 'string' || !team.memberIds.includes(accountId)) return 'not-member';
    await client.query('UPDATE tournament_teams SET captain_id = $2 WHERE id = $1', [team.id, accountId]);
    // An open report to the team moves to the bell of the new captain.
    tournament.notify(team.captainId);
    tournament.notify(accountId);
    return 'saved';
  });

// Members, invitations and the place go with the team.
export const dissolveTeam = (account: Actor, id: string, teamId: unknown): Result =>
  changeTeam(id, teamId, async (client, tournament, team) => {
    const problem = rightsProblem(account, tournament, team)
      ?? dissolveProblem(tournament.state, await holdsPlace(client, team.id));
    if (problem) return problem;
    if (!canManageTournaments(account) && await hasAttempts(client, { teamId: team.id }, id)) return 'has-attempts';
    const { rows } = await client.query<{ accountId: string }>(
      'SELECT account_id::text AS "accountId" FROM tournament_team_invitations WHERE team_id = $1', [team.id],
    );
    for (const { accountId } of rows) tournament.notify(accountId);
    await client.query('DELETE FROM tournament_teams WHERE id = $1', [team.id]);
    return 'saved';
  });

// A leader puts an account into an existing team, also after the deadline.
export async function admitMember(account: Actor, id: string, teamId: unknown, accountId: unknown): Result {
  if (!canManageTournaments(account)) return 'forbidden';
  return changeTeam(id, teamId, async (client, tournament, team) => {
    if (!isEntityId(accountId) || !await isActiveAccount(client, accountId as string)) return 'unknown-account';
    const member = accountId as string;
    const problem = admitMemberProblem(
      tournament.state, tournament, team.memberIds.length, tournament, await isParticipating(client, id, member),
      await holdsPlace(client, team.id),
    );
    if (problem) return problem;
    await addMember(client, tournament, id, team.id, member);
    return 'saved';
  });
}
