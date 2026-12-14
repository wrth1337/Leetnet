'use client';

import { useState, type FormEvent } from 'react';
import { formatExactTime } from '@/domain/time-format';
import {
  attemptProblem, attemptStatusLabel, decisionProblem, formatAttempt, ranking, scoringOf, usedAttempts,
  type Attempt, type Rank,
} from '@/domain/tournament-leaderboard';
import { registrationProblem, registrationState, type TournamentDetail, type TournamentState } from '@/domain/tournaments';
import { Button, ButtonLink } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { Actions, useAction } from '@/ui/components/dialog-action';
import { EmptyState } from '@/ui/components/empty-state';
import { FormField } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';
import { PersonLink } from '@/ui/components/person-link';
import { RowMenu } from '@/ui/components/row-menu';
import { Select } from '@/ui/components/select';
import { StatusDot } from '@/ui/components/status-dot';
import { CloseIcon, PlusIcon } from '@/ui/icons';
import { CompetitorName } from './competitor-name';
import { startTime } from './start-time';
import { useTeamAction } from './team-parts';
import type { Confirmation } from './tournament-dialogs';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

type Props = {
  tournament: TournamentDetail;
  state: TournamentState;
  canManage: boolean;
  viewerId: string;
  now: number;
  onChanged: () => void;
  onConfirm: (confirmation: Confirmation) => void;
};

// 'report' is an attempt of one's own, 'enter' one a leader enters for somebody.
type Entering = 'report' | 'enter' | null;

// The tab "Leaderboard": the own next step, the ranking and every attempt (docs/design-system.md, "Leaderboard").
export function LeaderboardTab(props: Props) {
  const language = useLanguage();
  const texts = useTexts().tournamentsPlay.leaderboard;
  const { tournament, state, canManage, now } = props;
  const [entering, setEntering] = useState<Entering>(null);
  const scoring = tournament.scoring!;
  const rows = ranking(scoring, tournament.competitors.map((entry) => entry.entryId), tournament.attempts);
  const running = state === 'running';
  const limit = tournament.attemptLimit;

  if (state === 'open') {
    return (
      <>
        <MyAttemptsBar {...props} rows={rows} onReport={() => setEntering('report')} />
        <EmptyState>{texts.startsAt(startTime(language, tournament.startsAt, now))}</EmptyState>
      </>
    );
  }
  return (
    <div className="leaderboard">
      <MyAttemptsBar {...props} rows={rows} onReport={() => setEntering('report')} />
      <section aria-labelledby="ranking-title">
        <h2 id="ranking-title">{texts.title}</h2>
        <p className="group-hint">{texts.rule(scoring, limit)}</p>
        {rows.length === 0 ? <EmptyState>{texts.nobody}</EmptyState> : <Ranking tournament={tournament} rows={rows} />}
      </section>
      <section aria-labelledby="attempts-title" id="attempts">
        <div className="leaderboard-head">
          <h2 id="attempts-title">{texts.attempts}</h2>
          {canManage && running && rows.length > 0 && (
            <Button type="button" onClick={() => setEntering('enter')}><PlusIcon />{texts.enter}</Button>
          )}
        </div>
        <Attempts {...props} />
      </section>
      <AttemptDialog entering={entering} tournament={tournament} onClose={() => setEntering(null)} onChanged={props.onChanged} />
    </div>
  );
}

function Ranking({ tournament, rows }: { tournament: TournamentDetail; rows: Rank[] }) {
  const language = useLanguage();
  const texts = useTexts().tournamentsPlay.leaderboard;
  return (
    <table className="data-table standings">
      <caption className="visually-hidden">{texts.title}</caption>
      <thead>
        <tr>
          <th scope="col" className="standings-number"><span aria-hidden="true">{texts.placeShort}</span><span className="visually-hidden">{texts.place}</span></th>
          <th scope="col">{tournament.entryKind === 'team' ? texts.team : texts.participant}</th>
          <th scope="col" className="standings-number">{texts.attemptsColumn}</th>
          <th scope="col" className="standings-number">{texts.best}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const mine = tournament.competitors.some((entry) => entry.entryId === row.entryId && entry.mine);
          return (
            <tr key={row.entryId} data-mine={mine || undefined}>
              <td className="standings-number">{row.place ?? '–'}</td>
              <th scope="row">
                <span className="standings-name">
                  <CompetitorName tournament={tournament} entryId={row.entryId} />
                  {mine && <span className="match-mine">{texts.you}</span>}
                </span>
              </th>
              <td className="standings-number">{row.attempts}</td>
              <td className="standings-number">{row.best === null ? '–' : formatAttempt(tournament.scoring!, row.best, language)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// The next step of whoever takes part, or the way to the registration.
function MyAttemptsBar({ tournament, state, viewerId, now, rows, onReport }: Props & { rows: Rank[]; onReport: () => void }) {
  const language = useLanguage();
  const texts = useTexts().tournamentsPlay.leaderboard;
  const mine = tournament.competitors.find((entry) => entry.mine);
  if (state === 'cancelled') return null;
  if (!mine) {
    const registration = registrationState(tournament.format, state);
    if (registrationProblem(registration, tournament, tournament.joined) !== null) return null;
    return (
      <section className="my-match" aria-label={texts.myMatch}>
        <div className="my-match-text">
          <h2>{texts.myMatch}</h2>
          <p>{texts.notRegistered}</p>
        </div>
        <ButtonLink href={`/tournaments/${tournament.id}/info`} variant="primary">{texts.toRegistration}</ButtonLink>
      </section>
    );
  }
  const row = rows.find((entry) => entry.entryId === mine.entryId)!;
  const open = tournament.attempts.filter((attempt) => attempt.entryId === mine.entryId && attempt.status === 'open').length;
  const limit = tournament.attemptLimit;
  const actor = mine.actorId === viewerId;
  const canReport = actor && attemptProblem(state, usedAttempts(tournament.attempts, mine.entryId), limit) === null;
  const best = row.best === null ? null : texts.bestValue(formatAttempt(tournament.scoring!, row.best, language), row.place);
  let text: string;
  let detail: string | null = null;
  if (state === 'finished') {
    text = row.place === null ? texts.noValid : texts.yourResult(row.place);
  } else if (state === 'open') {
    text = texts.youAreIn(startTime(language, tournament.startsAt, now));
  } else {
    text = open > 0 ? texts.waiting(open) : best ?? texts.noneYet;
    detail = !actor ? texts.captainReports
      : limit === null ? null
        : canReport ? texts.remaining(limit - row.attempts, limit) : texts.allUsed;
  }
  return (
    <section className="my-match" aria-label={texts.myMatch}>
      <div className="my-match-text">
        <h2>{texts.myMatch}</h2>
        <p>{text}</p>
        {detail && <p className="my-match-detail">{detail}</p>}
      </div>
      {canReport && <Button type="button" variant="primary" onClick={onReport}>{texts.report}</Button>}
    </section>
  );
}

// Open attempts first, as they wait for a leader; then the latest first.
function Attempts({ tournament, state, canManage, onChanged, onConfirm }: Props) {
  const language = useLanguage();
  const allTexts = useTexts();
  const texts = allTexts.tournamentsPlay.leaderboard;
  const { saving, error, send } = useTeamAction(tournament.id, onChanged);
  const attempts = [...tournament.attempts].sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open'));
  if (attempts.length === 0) return <EmptyState>{texts.noAttempts}</EmptyState>;
  const nameOf = (attempt: Attempt) => tournament.competitors.find((entry) => entry.entryId === attempt.entryId)?.name ?? '';
  const reject = (attempt: Attempt) => onConfirm({
    intent: 'reject-attempt', fields: { attemptId: attempt.id }, title: texts.rejectTitle, confirmLabel: texts.rejectLabel,
    danger: true,
    question: (
      <>
        {texts.rejectQuestion.before}<strong>{nameOf(attempt)}</strong>{texts.rejectQuestion.middle}
        <strong>{formatAttempt(tournament.scoring!, attempt.value, language)}</strong>{texts.rejectQuestion.after}
      </>
    ),
  });
  return (
    <>
      {error && <Notice kind="error">{error}</Notice>}
      <ul className="tournament-list" aria-label={texts.attempts}>
        {attempts.map((attempt) => {
          const label = attemptStatusLabel(attempt.status, allTexts.tournaments);
          const value = formatAttempt(tournament.scoring!, attempt.value, language);
          const decidable = canManage && decisionProblem(state, attempt.status, 'rejected') === null;
          return (
            <li className="tournament-row attempt" key={attempt.id}>
              <div className="tournament-row-text">
                <p><CompetitorName tournament={tournament} entryId={attempt.entryId} /> · <strong>{value}</strong></p>
                <p className="attempt-meta">
                  {texts.by} <PersonLink id={attempt.reporter.id}>{attempt.reporter.nickname}</PersonLink>,{' '}
                  {formatExactTime(language, new Date(attempt.reportedAt))}
                </p>
              </div>
              <StatusDot tone={label.tone}>{label.text}</StatusDot>
              {decidable && attempt.status === 'open' && (
                <span className="attempt-actions">
                  <Button size="sm" type="button" disabled={saving} aria-label={texts.acceptLabel(value, nameOf(attempt))}
                    onClick={() => void send('accept-attempt', { attemptId: attempt.id })}>{texts.accept}</Button>
                  <Button size="sm" type="button" variant="ghost" disabled={saving}
                    aria-label={texts.rejectAria(value, nameOf(attempt))} onClick={() => reject(attempt)}>{texts.rejectLabel}</Button>
                </span>
              )}
              {decidable && attempt.status === 'accepted' && (
                <RowMenu name={texts.attemptName(value, nameOf(attempt))}>
                  <li><button type="button" className="menu-danger" onClick={() => reject(attempt)}><CloseIcon />{texts.rejectLabel}</button></li>
                </RowMenu>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function AttemptDialog({ entering, tournament, onClose, onChanged }: {
  entering: Entering; tournament: TournamentDetail; onClose: () => void; onChanged: () => void;
}) {
  const texts = useTexts().tournamentsPlay.leaderboard;
  return (
    <Dialog open={entering !== null} title={entering === 'enter' ? texts.enterTitle : texts.reportTitle} size="sm" onClose={onClose}>
      {entering && <AttemptForm entering={entering} tournament={tournament} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function AttemptForm({ entering, tournament, onClose, onChanged }: {
  entering: 'report' | 'enter'; tournament: TournamentDetail; onClose: () => void; onChanged: () => void;
}) {
  const texts = useTexts().tournamentsPlay.leaderboard;
  const scoringTexts = useTexts().tournaments.labels.scorings;
  const { state, run } = useAction<unknown>(`/tournaments/${tournament.id}/actions`, () => {
    onChanged();
    onClose();
  }, { reload: onChanged });
  const [entryId, setEntryId] = useState(tournament.competitors[0]?.entryId ?? '');
  const busy = state.kind === 'saving' || state.kind === 'done';
  const scoring = scoringOf(tournament.scoring)!;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set('intent', entering === 'enter' ? 'enter-attempt' : 'attempt');
    await run(form);
    // A rejected attempt may mean the leaderboard moved on; behind the dialog it shows the new state.
    onChanged();
  }
  return (
    <form onSubmit={submit} noValidate>
      {entering === 'enter' && (
        <Select id="attempt-entry" name="entryId" label={tournament.entryKind === 'team' ? texts.team : texts.participant}
          value={entryId} onChange={setEntryId}
          options={tournament.competitors.map((entry) => ({ value: entry.entryId, label: entry.name }))} />
      )}
      <FormField id="attempt-value" name="value" label={scoringTexts[scoring.key].field} required autoComplete="off"
        inputMode={scoring.key === 'points' ? 'numeric' : 'text'}
        help={entering === 'enter' ? texts.helpEnter : texts.helpReport} />
      {state.kind === 'error' && <Notice kind="error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={busy} onClick={onClose}>{texts.cancel}</Button>
        <Button type="submit" variant="primary" disabled={busy}>{entering === 'enter' ? texts.submitEnter : texts.submitReport}</Button>
      </Actions>
    </form>
  );
}
