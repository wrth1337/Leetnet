'use client';

import { lazyDialog } from '@/ui/components/lazy-dialog';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import {
  canCancel, canCloseRegistration, canDelete, canRemoveEntries, formatLabel, hasStarted, participantCount,
  registrationProblem, registrationState, stateLabel, tournamentState, withdrawalProblem, type TournamentData, type TournamentDetail, type TournamentEntry,
  type TournamentState,
} from '@/domain/tournaments';
import { matchTab, settledPlaces } from '@/domain/tournament-groups';
import { waitingForLeaders } from '@/domain/tournament-results';
import { dropOutProblem, knockoutStartProblem, reinstateProblem } from '@/domain/tournament-corrections';
import { fullName } from '@/domain/chat-targets';
import { initialsOf } from '@/domain/initials';
import { AppLink } from '@/ui/components/app-link';
import { Avatar } from '@/ui/components/avatar';
import { Button, ButtonLink } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { EmptyState } from '@/ui/components/empty-state';
import { Notice } from '@/ui/components/notice';
import { PersonLink } from '@/ui/components/person-link';
import { postForm } from '@/ui/components/post-form';
import { RowMenu } from '@/ui/components/row-menu';
import { StatusDot } from '@/ui/components/status-dot';
import { TabLinks } from '@/ui/components/tab-links';
import { useServerClock } from '@/ui/components/use-server-clock';
import { ViewHeader } from '@/ui/components/view-header';
import { ScheduleIcon, CloseIcon, EditIcon, PlusIcon, TrashIcon } from '@/ui/icons';
import { Markdown } from '@/ui/markdown';
import { useRealtimeEvent } from '@/ui/realtime/connection';
import { useLiveData } from '@/ui/realtime/use-live-data';
import { TeamCard } from './team-card';
import type { TeamPicker } from './team-dialogs';
import { TeamList } from './team-list';
import { StandingsTab } from './standings-tab';
import { LeaderboardTab } from './leaderboard-tab';
import { DropOutItems } from './drop-out-items';
import type { Confirmation } from './tournament-dialogs';
import { boldValues } from '@/ui/i18n/template';
import { startTime } from './start-time';
import { timedRounds } from './timed-rounds';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

// The tree with its match panel loads with the tab that shows it.
const BracketTab = dynamic(() => import('./bracket-tab').then((m) => m.BracketTab));
const FoundTeamDialog = lazyDialog(() => import('./team-dialogs').then((m) => m.FoundTeamDialog), (props) => props.open);
const TeamPeopleDialog = lazyDialog(() => import('./team-dialogs').then((m) => m.TeamPeopleDialog), (props) => props.picker !== null);
const DependentsDialog = lazyDialog(() => import('./dependents-dialog').then((m) => m.DependentsDialog), (props) => props.change !== null);
const AdmitDialog = lazyDialog(() => import('./tournament-dialogs').then((m) => m.AdmitDialog), (props) => props.open);
const ConfirmDialog = lazyDialog(() => import('./tournament-dialogs').then((m) => m.ConfirmDialog), (props) => props.confirmation !== null);
const RoundTimesDialog = lazyDialog(() => import('./tournament-dialogs').then((m) => m.RoundTimesDialog), (props) => props.open);

export type TournamentTab = 'bracket' | 'table' | 'groups' | 'leaderboard' | 'info' | 'participants';

type OpenDialog =
  | { kind: 'admit' }
  | { kind: 'found-team' }
  | { kind: 'round-times' }
  | { kind: 'team-people'; picker: TeamPicker }
  | { kind: 'confirm'; confirmation: Confirmation }
  | { kind: 'reinstate'; entryId: string }
  | null;

// One tournament with its tabs. It loads again whenever the server signals a change and after a lost connection.
// Without a `tab` in the address it shows the infos before the start and afterwards the tab of the current phase.
export function TournamentView({ id, tab: requested, initial }: { id: string; tab?: TournamentTab; initial: TournamentData }) {
  const language = useLanguage();
  const allTexts = useTexts();
  const texts = allTexts.tournamentsView;
  const { data, failed, missing, reload } = useLiveData<TournamentData>(`/tournaments/${id}/data`);
  useRealtimeEvent(['tournaments:changed'], () => void reload());
  const { canManage, viewerId, tournament, now: serverNow } = data ?? initial;
  const teams = tournament.entryKind === 'team';
  const now = useServerClock(serverNow);
  const state = tournamentState(tournament, now);
  const label = stateLabel(state, tournament, allTexts.tournaments);
  const leaderboard = tournament.format === 'leaderboard';
  // A running leaderboard still takes participants and teams.
  const registration = registrationState(tournament.format, state);
  const router = useRouter();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const close = () => setDialog(null);
  const changed = () => void reload();
  const confirm = (confirmation: Confirmation) => setDialog({ kind: 'confirm', confirmation });
  const pick = (picker: TeamPicker) => setDialog({ kind: 'team-people', picker });
  const reinstate = (entryId: string) => setDialog({ kind: 'reinstate', entryId });
  const base = `/tournaments/${id}`;
  // The tabs of the system: the table, the groups before the tree, or the tree alone. The draw is shown on the first.
  const playTabs = {
    knockout: [{ key: 'bracket', label: texts.tabs.bracket }],
    round_robin: [{ key: 'table', label: texts.tabs.table }],
    groups: [{ key: 'groups', label: texts.tabs.groups }, { key: 'bracket', label: texts.tabs.bracket }],
    leaderboard: [{ key: 'leaderboard', label: texts.tabs.leaderboard }],
  } as const;
  const tabs: readonly { key: TournamentTab; label: string }[] = playTabs[tournament.format];
  const drawTab = tabs[0]!.key;
  const currentTab = tournament.knockoutStartedAt ? 'bracket' : drawTab;
  // An address of a tab this system does not have, as after a change of the system, shows the current one.
  const known = requested === 'info' || requested === 'participants' || tabs.some((entry) => entry.key === requested);
  const tab = requested ? (known ? requested : currentTab) : hasStarted(state) ? currentTab : 'info';
  const knockoutDue = knockoutStartProblem(state, tournament, tournament.matches) === null;
  // Disputed results only a leader can decide.
  const disputed = canManage && state === 'running' ? waitingForLeaders(tournament.matches) : [];
  // Attempts wait for a leader to accept or reject them.
  const openAttempts = canManage && state === 'running'
    ? tournament.attempts.filter((attempt) => attempt.status === 'open').length : 0;
  const waiting = disputed.length + openAttempts;
  const waitingHref = disputed.length > 0
    ? `${base}/${matchTab(tournament.format, disputed[0]!.group)}?match=${disputed[0]!.id}`
    : `${base}/leaderboard#attempts`;
  const [drawError, setDrawError] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);

  async function draw() {
    setDrawing(true);
    setDrawError(null);
    const form = new FormData();
    form.set('intent', 'draw');
    const result = await postForm(`${base}/actions`, form);
    setDrawing(false);
    changed();
    if (result.ok) router.push(`${base}/${drawTab}`);
    else setDrawError(result.data.error ?? texts.drawFailed);
  }

  // Deleted by someone else while the view was open: nothing of it can be used any more.
  if (missing) {
    return (
      <>
        <ViewHeader crumbs={[{ label: texts.crumb, href: '/tournaments' }, { label: tournament.title }]} title={tournament.title} />
        <EmptyState action={<ButtonLink href="/tournaments">{texts.toList}</ButtonLink>}>
          {texts.gone}
        </EmptyState>
      </>
    );
  }

  return (
    <>
      <ViewHeader crumbs={[{ label: texts.crumb, href: '/tournaments' }, { label: tournament.title }]} title={tournament.title}
        action={canManage && (
          <>
            {/* The next step of the leader. While registration is open it stays secondary: the one primary action
                of the view is then the own registration. */}
            {!leaderboard && canCloseRegistration(state) && (
              <Button type="button" onClick={() => confirm({
                intent: 'close', title: texts.actions.close.title, confirmLabel: texts.actions.close.title,
                question: <>{boldValues(texts.actions.close.question, tournament.title)}</>,
              })}>{texts.actions.close.title}</Button>
            )}
            {state === 'closed' && !tournament.seeding && (
              <Button type="button" variant="primary" disabled={drawing} onClick={() => void draw()}>{texts.draw}</Button>
            )}
            {state === 'closed' && tournament.seeding && (tab === drawTab ? (
              <Button type="button" variant="primary" onClick={() => confirm({
                intent: 'start', fields: { seeding: tournament.seeding!.join(',') }, title: texts.actions.start.title,
                confirmLabel: texts.actions.start.confirm,
                question: <>{boldValues(texts.actions.start.question, tournament.title)}</>,
                done: () => { close(); changed(); router.push(`${base}/${drawTab}`); },
              })}>{texts.actions.start.confirm}</Button>
            ) : (
              // Starting holds for the seeding on screen, so it is offered next to it.
              <ButtonLink href={`${base}/${drawTab}`} variant="primary">{texts.viewSeeding}</ButtonLink>
            ))}
            {knockoutDue && (
              <Button type="button" variant="primary" onClick={() => confirm({
                intent: 'start-knockout', title: texts.actions.startKnockout.title, confirmLabel: texts.actions.startKnockout.title,
                question: <>{boldValues(texts.actions.startKnockout.question, tournament.title)}</>,
                done: () => { close(); changed(); router.push(`${base}/bracket`); },
              })}>{texts.actions.startKnockout.title}</Button>
            )}
            {leaderboard && state === 'running' && (
              <Button type="button" onClick={() => confirm({
                intent: 'close-leaderboard', title: texts.actions.closeLeaderboard.title, confirmLabel: texts.actions.closeLeaderboard.confirm,
                question: <>{boldValues(texts.actions.closeLeaderboard.question, tournament.title)}</>,
              })}>{texts.actions.closeLeaderboard.title}</Button>
            )}
            {leaderboard && state === 'finished' && (
              <Button type="button" onClick={() => confirm({
                intent: 'reopen-leaderboard', title: texts.actions.reopenLeaderboard.title, confirmLabel: texts.actions.reopenLeaderboard.confirm,
                question: <>{boldValues(texts.actions.reopenLeaderboard.question, tournament.title)}</>,
              })}>{texts.actions.reopenLeaderboard.confirm}</Button>
            )}
            <RowMenu name={tournament.title}>
              <li><AppLink href={`${base}/edit`}><EditIcon />{texts.actions.edit}</AppLink></li>
              {state !== 'cancelled' && state !== 'finished' && timedRounds(tournament).length > 0 && (
                <li>
                  <button type="button" onClick={() => setDialog({ kind: 'round-times' })}><ScheduleIcon />{texts.actions.roundTimes}</button>
                </li>
              )}
              {canCancel(state) && (
                <li>
                  <button type="button" onClick={() => confirm({
                    intent: 'cancel', title: texts.actions.cancel.title, confirmLabel: texts.actions.cancel.confirm, danger: true,
                    question: <>{boldValues(texts.actions.cancel.question, tournament.title)}</>,
                  })}><CloseIcon />{texts.actions.cancel.item}</button>
                </li>
              )}
              {canDelete(tournament.startedAt) && (
                <li>
                  <button type="button" className="menu-danger" onClick={() => confirm({
                    intent: 'delete', title: texts.actions.delete.title, confirmLabel: texts.actions.delete.confirm, danger: true,
                    question: <>{boldValues(texts.actions.delete.question, tournament.title)}</>,
                    done: () => router.push('/tournaments'),
                  })}><TrashIcon />{texts.actions.delete.item}</button>
                </li>
              )}
            </RowMenu>
          </>
        )}>
        <p className="tournament-facts">
          <StatusDot tone={label.tone}>{label.text}</StatusDot>
          <span>{formatLabel(tournament.format, allTexts.tournaments)}</span>
          {tournament.gameMode && <span>{tournament.gameMode}</span>}
          <span>{participantCount(tournament, allTexts.tournaments)}</span>
          <span>{texts.starts(startTime(language, tournament.startsAt, now))}</span>
        </p>
      </ViewHeader>
      {failed && <Notice kind="error">{texts.refreshFailed}</Notice>}
      {drawError && <Notice kind="error">{drawError}</Notice>}
      {waiting > 0 && (
        <Notice kind="info">
          <AppLink href={waitingHref}>
            {texts.waiting(waiting)}
          </AppLink>
        </Notice>
      )}
      <TabLinks label={texts.tabs.label} current={tab} links={[
        ...tabs.map(({ key, label }) => ({ key, label, href: `${base}/${key}` })),
        { key: 'participants', href: `${base}/participants`, label: teams ? texts.tabs.teams : texts.tabs.participants },
        { key: 'info', href: `${base}/info`, label: texts.tabs.info },
      ]} />
      {tab === 'bracket' ? (
        <BracketTab tournament={tournament} state={state} canManage={canManage} viewerId={viewerId} now={now}
          onChanged={changed} />
      ) : tab === 'table' || tab === 'groups' ? (
        <StandingsTab tournament={tournament} state={state} canManage={canManage} viewerId={viewerId} now={now}
          onChanged={changed} />
      ) : tab === 'leaderboard' ? (
        <LeaderboardTab tournament={tournament} state={state} canManage={canManage} viewerId={viewerId} now={now}
          onChanged={changed} onConfirm={confirm} />
      ) : tab === 'info' ? (
        <Info tournament={tournament} state={registration} now={now} onChanged={changed}
          card={teams && (
            <TeamCard tournament={tournament} viewerId={viewerId} state={registration} now={now} onChanged={changed}
              onFound={() => setDialog({ kind: 'found-team' })} onPick={pick} onConfirm={confirm} />
          )} />
      ) : teams ? (
        <TeamList tournament={tournament} state={registration} canManage={canManage} onChanged={changed} onPick={pick}
          onConfirm={confirm} onReinstate={reinstate} />
      ) : (
        <Participants tournament={tournament} state={registration} canManage={canManage}
          canRemove={canRemoveEntries(registration)} canAdmit={registration === 'open' || registration === 'closed'} onConfirm={confirm} onReinstate={reinstate}
          onAdmit={() => setDialog({ kind: 'admit' })}
          onRemove={(entry) => confirm({
            intent: 'remove', fields: { entryId: entry.id }, title: texts.participants.removeTitle, confirmLabel: texts.participants.remove, danger: true,
            question: (
              <>
                {boldValues(texts.participants.removeQuestion, entry.nickname, tournament.title)}
                {tournament.attempts.some((attempt) => attempt.entryId === entry.id) && texts.participants.deletesAttempts}
              </>
            ),
          })} />
      )}
      <AdmitDialog open={dialog?.kind === 'admit'} tournament={tournament} onClose={close} onChanged={changed} />
      <FoundTeamDialog open={dialog?.kind === 'found-team'} tournamentId={id} onClose={close} onChanged={changed} />
      <TeamPeopleDialog picker={dialog?.kind === 'team-people' ? dialog.picker : null} tournament={tournament}
        onClose={close} onChanged={changed} />
      <RoundTimesDialog open={dialog?.kind === 'round-times'} tournament={tournament} onClose={close} onChanged={changed} />
      <DependentsDialog change={dialog?.kind === 'reinstate' ? dialog : null} tournament={tournament} onClose={close}
        onChanged={changed} />
      <ConfirmDialog id={id} confirmation={dialog?.kind === 'confirm' ? dialog.confirmation : null}
        onClose={close} onChanged={changed} />
    </>
  );
}

// `card` replaces the own registration in a team tournament.
function Info({ tournament, state, now, card, onChanged }: {
  tournament: TournamentDetail; state: TournamentState; now: number; card: ReactNode; onChanged: () => void;
}) {
  const texts = useTexts().tournamentsView.info;
  return (
    <>
      {card || <Registration tournament={tournament} state={state} now={now} onChanged={onChanged} />}
      {tournament.location && <p>{texts.location(tournament.location)}</p>}
      {tournament.rules
        ? <div className="content-body"><Markdown source={tournament.rules} /></div>
        : <EmptyState>{texts.noRules}</EmptyState>}
    </>
  );
}

// The own registration: sign up, sign off, or why neither works.
function Registration({ tournament, state, now, onChanged }: {
  tournament: TournamentDetail; state: TournamentState; now: number; onChanged: () => void;
}) {
  const language = useLanguage();
  const allTexts = useTexts();
  const texts = allTexts.tournamentsView.registration;
  const reasons = allTexts.tournamentsView.reasons;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const joinProblem = registrationProblem(state, tournament, tournament.joined);
  const leaveProblem = withdrawalProblem(state, tournament.joined);
  // From the first attempt on only a leader takes somebody out of a leaderboard.
  const own = tournament.competitors.find((competitor) => competitor.mine);
  const attempted = tournament.attempts.some((attempt) => attempt.entryId === own?.entryId);
  const deadline = tournament.format === 'leaderboard' ? null : startTime(language, tournament.registrationClosesAt, now);

  async function send(intent: 'register' | 'withdraw') {
    setSaving(true);
    setError(null);
    const form = new FormData();
    form.set('intent', intent);
    const result = await postForm(`/tournaments/${tournament.id}/actions`, form);
    setSaving(false);
    if (!result.ok) setError(result.data.error ?? allTexts.common.changeFailed);
    onChanged();
  }

  return (
    <Card title={texts.title} titleId="tournament-registration">
      {tournament.joined ? (
        <>
          <p>{texts.joined}</p>
          <p className="card-hint">
            {leaveProblem !== null ? reasons[state === 'cancelled' ? 'cancelled' : 'closed']
              : attempted ? texts.afterAttempt
                : deadline ? texts.withdrawUntil(deadline) : texts.withdrawUntilAttempt}
          </p>
        </>
      ) : joinProblem && joinProblem !== 'already' ? (
        <p>{reasons[joinProblem]}</p>
      ) : (
        <p>{deadline ? texts.registerUntil(deadline) : texts.registerUntilClosed}</p>
      )}
      {error && <Notice kind="error">{error}</Notice>}
      {(joinProblem === null || (leaveProblem === null && !attempted)) && (
        <div className="tournament-registration-action">
          {joinProblem === null ? (
            <Button variant="primary" type="button" disabled={saving} onClick={() => void send('register')}>{texts.register}</Button>
          ) : (
            <Button type="button" disabled={saving} onClick={() => void send('withdraw')}>{texts.withdraw}</Button>
          )}
        </div>
      )}
    </Card>
  );
}

function Participants({ tournament, state, canManage, canAdmit, canRemove, onAdmit, onRemove, onConfirm, onReinstate }: {
  tournament: TournamentDetail; state: TournamentState; canManage: boolean; canAdmit: boolean; canRemove: boolean;
  onAdmit: () => void; onRemove: (entry: TournamentEntry) => void;
  onConfirm: (confirmation: Confirmation) => void; onReinstate: (entryId: string) => void;
}) {
  const allTexts = useTexts();
  const texts = allTexts.tournamentsView.participants;
  const settled = settledPlaces(tournament, state, allTexts.tournaments);
  // A leaderboard has no matches to drop out of.
  const drops = tournament.format !== 'leaderboard';
  const knockoutStarted = tournament.knockoutStartedAt !== null;
  return (
    <section aria-label={texts.label} className="tournament-participants">
      {canManage && canAdmit && (
        <div>
          <Button type="button" onClick={onAdmit}><PlusIcon />{texts.admit}</Button>
        </div>
      )}
      {tournament.entries.length === 0 ? <EmptyState>{texts.none}</EmptyState> : (
        <ul className="tournament-list">
          {tournament.entries.map((entry) => {
            const competitor = tournament.competitors.find((other) => other.entryId === entry.id);
            // Whether the menu has an entry about dropping out.
            const canDropOut = drops && competitor && (dropOutProblem(state, competitor, tournament.matches) === null
              || reinstateProblem(state, competitor, knockoutStarted) === null);
            return (
            <li className="tournament-row" key={entry.id}>
              <PersonLink id={entry.accountId} avatarOnly>
                <Avatar id={entry.accountId}>{initialsOf(entry.firstName, entry.lastName, entry.nickname)}</Avatar>
              </PersonLink>
              <div className="tournament-row-text">
                <p><PersonLink id={entry.accountId}>{entry.nickname}</PersonLink></p>
                <p>{fullName(entry)}{entry.seat !== null && ` · ${texts.seat(entry.seat)}`}</p>
              </div>
              {(settled.has(entry.id) || competitor?.withdrawn || entry.disabled) && (
                <p className="tournament-row-state">
                  {settled.has(entry.id) && <span className="tournament-placement">{settled.get(entry.id)}</span>}
                  {competitor?.withdrawn && <StatusDot tone="warning">{texts.droppedOut}</StatusDot>}
                  {entry.disabled && <StatusDot>{texts.disabled}</StatusDot>}
                </p>
              )}
              {canManage && (canRemove || canDropOut) && (
                <RowMenu name={entry.nickname}>
                  {canRemove && (
                    <li>
                      <button type="button" className="menu-danger" onClick={() => onRemove(entry)}><TrashIcon />{texts.remove}</button>
                    </li>
                  )}
                  {drops && competitor && (
                    <DropOutItems state={state} knockoutStarted={knockoutStarted} competitor={competitor} matches={tournament.matches} onConfirm={onConfirm} onReinstate={onReinstate} />
                  )}
                </RowMenu>
              )}
            </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
