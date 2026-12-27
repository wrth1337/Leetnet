import type { NextRequest } from 'next/server';
import { requestLanguage } from '@/app/language-http';
import { answer, failure, readForm, versionConflict, withSignedInAccount } from '@/app/route-http';
import { tournamentFailure, tournamentFields } from '@/app/tournaments/tournaments-http';
import { draw, enterResult, moveInSeeding, setRoundTimes, start, startKnockout } from '@/server/tournament-bracket';
import { correctResult, dropOut, reinstate } from '@/server/tournament-corrections';
import {
  acceptAttempt, closeLeaderboard, enterAttempt, rejectAttempt, reopenLeaderboard, reportAttempt,
} from '@/server/tournament-leaderboard';
import { confirmResult, disputeResult, reportResult } from '@/server/tournament-results';
import {
  acceptInvitation, admitMember, declineInvitation, dissolveTeam, foundTeam, invite, joinTeam, leaveTeam, removeMember,
  setTeamOpen, transferCaptain, withdrawInvitation,
} from '@/server/tournament-teams';
import {
  admitParticipant, cancelTournament, closeRegistration, deleteTournament, register, removeEntry, updateTournament,
  withdraw,
} from '@/server/tournaments';

type Account = Parameters<typeof register>[0];

const actions = {
  update: (account: Account, id: string, form: FormData) =>
    updateTournament(account, id, form.get('version'), tournamentFields(form)),
  close: closeRegistration,
  cancel: cancelTournament,
  delete: deleteTournament,
  register,
  withdraw,
  draw,
  'move-seed': (account: Account, id: string, form: FormData) =>
    moveInSeeding(account, id, form.get('entryId'), form.get('direction'), form.get('seeding')),
  start: (account: Account, id: string, form: FormData) => start(account, id, form.get('seeding')),
  'start-knockout': (account: Account, id: string) => startKnockout(account, id),
  'round-times': (account: Account, id: string, form: FormData) =>
    setRoundTimes(account, id, form.get('version'), (key) => form.get(key)),
  result: (account: Account, id: string, form: FormData) =>
    enterResult(account, id, form.get('matchId'), form.get('homeScore'), form.get('awayScore'), form.get('revision')),
  correct: (account: Account, id: string, form: FormData) => correctResult(
    account, id, form.get('matchId'), form.get('homeScore'), form.get('awayScore'), form.get('dependents'),
  ),
  'drop-out': (account: Account, id: string, form: FormData) => dropOut(account, id, form.get('entryId')),
  reinstate: (account: Account, id: string, form: FormData) =>
    reinstate(account, id, form.get('entryId'), form.get('dependents')),
  report: (account: Account, id: string, form: FormData) =>
    reportResult(account, id, form.get('matchId'), form.get('homeScore'), form.get('awayScore')),
  confirm: (account: Account, id: string, form: FormData) =>
    confirmResult(account, id, form.get('matchId'), form.get('revision')),
  dispute: (account: Account, id: string, form: FormData) =>
    disputeResult(account, id, form.get('matchId'), form.get('revision'), form.get('reason')),
  attempt: (account: Account, id: string, form: FormData) => reportAttempt(account, id, form.get('value')),
  'enter-attempt': (account: Account, id: string, form: FormData) =>
    enterAttempt(account, id, form.get('entryId'), form.get('value')),
  'accept-attempt': (account: Account, id: string, form: FormData) => acceptAttempt(account, id, form.get('attemptId')),
  'reject-attempt': (account: Account, id: string, form: FormData) => rejectAttempt(account, id, form.get('attemptId')),
  'close-leaderboard': closeLeaderboard,
  'reopen-leaderboard': reopenLeaderboard,
  admit: (account: Account, id: string, form: FormData) => admitParticipant(account, id, form.get('accountId')),
  remove: (account: Account, id: string, form: FormData) => removeEntry(account, id, form.get('entryId')),
  'found-team': (account: Account, id: string, form: FormData) =>
    foundTeam(account, id, form.get('name'), form.get('open') === 'true'),
  'join-team': (account: Account, id: string, form: FormData) => joinTeam(account, id, form.get('teamId')),
  'leave-team': (account: Account, id: string, form: FormData) => leaveTeam(account, id, form.get('teamId')),
  'team-open': (account: Account, id: string, form: FormData) =>
    setTeamOpen(account, id, form.get('teamId'), form.get('open') === 'true'),
  invite: (account: Account, id: string, form: FormData) =>
    invite(account, id, form.get('teamId'), form.get('accountId')),
  'withdraw-invitation': (account: Account, id: string, form: FormData) =>
    withdrawInvitation(account, id, form.get('teamId'), form.get('accountId')),
  accept: (account: Account, id: string, form: FormData) => acceptInvitation(account, id, form.get('teamId')),
  decline: (account: Account, id: string, form: FormData) => declineInvitation(account, id, form.get('teamId')),
  'remove-member': (account: Account, id: string, form: FormData) =>
    removeMember(account, id, form.get('teamId'), form.get('accountId')),
  'transfer-captain': (account: Account, id: string, form: FormData) =>
    transferCaptain(account, id, form.get('teamId'), form.get('accountId')),
  'dissolve-team': (account: Account, id: string, form: FormData) => dissolveTeam(account, id, form.get('teamId')),
  'admit-member': (account: Account, id: string, form: FormData) =>
    admitMember(account, id, form.get('teamId'), form.get('accountId')),
};

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withSignedInAccount(request, { feature: 'tournaments', log: 'Could not change the tournament:' }, async (account, texts) => {
    const { id } = await params;
    const form = await readForm(request);
    const intent = form?.get('intent');
    if (!form || typeof intent !== 'string' || !Object.hasOwn(actions, intent)) return failure(400, texts.common.invalidRequest);

    const result = await actions[intent as keyof typeof actions](account, id, form);
    if (result === 'saved') return answer({ result });
    if (typeof result === 'object' && 'outdated' in result) {
      return versionConflict<unknown>(texts.tournamentsServer.versionConflict, result.outdated);
    }
    return tournamentFailure(result, texts, requestLanguage(request, account));
  });
}
