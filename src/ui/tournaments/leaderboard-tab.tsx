'use client';

import { useState, type FormEvent } from 'react';
import { formatExactTime } from '@/domain/time-format';
import {
  attemptProblem, attemptStatusLabels, decisionProblem, formatAttempt, ranking, scoringOf, usedAttempts,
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
import { useLanguage } from '@/ui/i18n/language-provider';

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

// The tab "Rangliste": the own next step, the ranking and every attempt (docs/design-system.md, "Rangliste").
export function LeaderboardTab(props: Props) {
  const language = useLanguage();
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
        <EmptyState>Die Rangliste läuft ab {startTime(language, tournament.startsAt, now)}. Dann können Versuche gemeldet werden.</EmptyState>
      </>
    );
  }
  return (
    <div className="leaderboard">
      <MyAttemptsBar {...props} rows={rows} onReport={() => setEntering('report')} />
      <section aria-labelledby="ranking-title">
        <h2 id="ranking-title">Rangliste</h2>
        <p className="group-hint">
          Es zählt der beste gültige Versuch: {scoring === 'points' ? 'die höchsten Punkte' : 'die kürzeste Zeit'} gewinnt.{' '}
          {limit === null ? 'Die Zahl der Versuche ist unbegrenzt.' : limit === 1 ? 'Jeder hat einen Versuch.' : `Jeder hat ${limit} Versuche.`}
        </p>
        {rows.length === 0 ? <EmptyState>Noch niemand angemeldet.</EmptyState> : <Ranking tournament={tournament} rows={rows} />}
      </section>
      <section aria-labelledby="attempts-title" id="attempts">
        <div className="leaderboard-head">
          <h2 id="attempts-title">Versuche</h2>
          {canManage && running && rows.length > 0 && (
            <Button type="button" onClick={() => setEntering('enter')}><PlusIcon />Versuch eintragen</Button>
          )}
        </div>
        <Attempts {...props} />
      </section>
      <AttemptDialog entering={entering} tournament={tournament} onClose={() => setEntering(null)} onChanged={props.onChanged} />
    </div>
  );
}

function Ranking({ tournament, rows }: { tournament: TournamentDetail; rows: Rank[] }) {
  return (
    <table className="data-table standings">
      <caption className="visually-hidden">Rangliste</caption>
      <thead>
        <tr>
          <th scope="col" className="standings-number"><span aria-hidden="true">Pl.</span><span className="visually-hidden">Platz</span></th>
          <th scope="col">{tournament.entryKind === 'team' ? 'Team' : 'Teilnehmer'}</th>
          <th scope="col" className="standings-number">Versuche</th>
          <th scope="col" className="standings-number">Bester Wert</th>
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
                  {mine && <span className="match-mine">Du</span>}
                </span>
              </th>
              <td className="standings-number">{row.attempts}</td>
              <td className="standings-number">{row.best === null ? '–' : formatAttempt(tournament.scoring!, row.best)}</td>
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
  const mine = tournament.competitors.find((entry) => entry.mine);
  if (state === 'cancelled') return null;
  if (!mine) {
    const registration = registrationState(tournament.format, state);
    if (registrationProblem(registration, tournament, tournament.joined) !== null) return null;
    return (
      <section className="my-match" aria-label="Dein Spiel">
        <div className="my-match-text">
          <h2>Dein Spiel</h2>
          <p>Du bist noch nicht angemeldet.</p>
        </div>
        <ButtonLink href={`/tournaments/${tournament.id}/info`} variant="primary">Zur Anmeldung</ButtonLink>
      </section>
    );
  }
  const row = rows.find((entry) => entry.entryId === mine.entryId)!;
  const open = tournament.attempts.filter((attempt) => attempt.entryId === mine.entryId && attempt.status === 'open').length;
  const limit = tournament.attemptLimit;
  const actor = mine.actorId === viewerId;
  const canReport = actor && attemptProblem(state, usedAttempts(tournament.attempts, mine.entryId), limit) === null;
  const best = row.best === null ? null : `Dein bester Wert: ${formatAttempt(tournament.scoring!, row.best)} · Platz ${row.place}`;
  let text: string;
  let detail: string | null = null;
  if (state === 'finished') {
    text = row.place === null ? 'Du hast keinen gültigen Versuch.' : `Dein Ergebnis: ${row.place}. Platz`;
  } else if (state === 'open') {
    text = `Du bist dabei. Die Rangliste läuft ab ${startTime(language, tournament.startsAt, now)}.`;
  } else {
    text = open > 0
      ? `${open === 1 ? '1 Versuch wartet' : `${open} Versuche warten`} auf die Bestätigung der Turnierleitung.`
      : best ?? 'Noch kein gültiger Versuch.';
    detail = !actor ? 'Versuche meldet euer Kapitän.'
      : limit === null ? null
        : canReport ? `Noch ${limit - row.attempts} von ${limit} Versuchen.` : 'Alle Versuche sind verbraucht.';
  }
  return (
    <section className="my-match" aria-label="Dein Spiel">
      <div className="my-match-text">
        <h2>Dein Spiel</h2>
        <p>{text}</p>
        {detail && <p className="my-match-detail">{detail}</p>}
      </div>
      {canReport && <Button type="button" variant="primary" onClick={onReport}>Versuch melden</Button>}
    </section>
  );
}

// Open attempts first, as they wait for a leader; then the latest first.
function Attempts({ tournament, state, canManage, onChanged, onConfirm }: Props) {
  const language = useLanguage();
  const { saving, error, send } = useTeamAction(tournament.id, onChanged);
  const attempts = [...tournament.attempts].sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open'));
  if (attempts.length === 0) return <EmptyState>Noch keine Versuche.</EmptyState>;
  const nameOf = (attempt: Attempt) => tournament.competitors.find((entry) => entry.entryId === attempt.entryId)?.name ?? '';
  const reject = (attempt: Attempt) => onConfirm({
    intent: 'reject-attempt', fields: { attemptId: attempt.id }, title: 'Versuch ablehnen', confirmLabel: 'Ablehnen',
    danger: true,
    question: (
      <>
        Versuch von <strong>{nameOf(attempt)}</strong> mit <strong>{formatAttempt(tournament.scoring!, attempt.value)}</strong>{' '}
        ablehnen? Er zählt dann nicht mehr, und der Versuch ist wieder frei.
      </>
    ),
  });
  return (
    <>
      {error && <Notice kind="error">{error}</Notice>}
      <ul className="tournament-list" aria-label="Versuche">
        {attempts.map((attempt) => {
          const label = attemptStatusLabels[attempt.status];
          const value = formatAttempt(tournament.scoring!, attempt.value);
          const decidable = canManage && decisionProblem(state, attempt.status, 'rejected') === null;
          return (
            <li className="tournament-row attempt" key={attempt.id}>
              <div className="tournament-row-text">
                <p><CompetitorName tournament={tournament} entryId={attempt.entryId} /> · <strong>{value}</strong></p>
                <p className="attempt-meta">
                  von <PersonLink id={attempt.reporter.id}>{attempt.reporter.nickname}</PersonLink>,{' '}
                  {formatExactTime(language, new Date(attempt.reportedAt))}
                </p>
              </div>
              <StatusDot tone={label.tone}>{label.text}</StatusDot>
              {decidable && attempt.status === 'open' && (
                <span className="attempt-actions">
                  <Button size="sm" type="button" disabled={saving} aria-label={`${value} von ${nameOf(attempt)} bestätigen`}
                    onClick={() => void send('accept-attempt', { attemptId: attempt.id })}>Bestätigen</Button>
                  <Button size="sm" type="button" variant="ghost" disabled={saving}
                    aria-label={`${value} von ${nameOf(attempt)} ablehnen`} onClick={() => reject(attempt)}>Ablehnen</Button>
                </span>
              )}
              {decidable && attempt.status === 'accepted' && (
                <RowMenu name={`${value} von ${nameOf(attempt)}`}>
                  <li><button type="button" className="menu-danger" onClick={() => reject(attempt)}><CloseIcon />Ablehnen</button></li>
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
  return (
    <Dialog open={entering !== null} title={entering === 'enter' ? 'Versuch eintragen' : 'Versuch melden'} size="sm" onClose={onClose}>
      {entering && <AttemptForm entering={entering} tournament={tournament} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function AttemptForm({ entering, tournament, onClose, onChanged }: {
  entering: 'report' | 'enter'; tournament: TournamentDetail; onClose: () => void; onChanged: () => void;
}) {
  const { state, run } = useAction<unknown>(`/tournaments/${tournament.id}/actions`, () => {
    onChanged();
    onClose();
  });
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
        <Select id="attempt-entry" name="entryId" label={tournament.entryKind === 'team' ? 'Team' : 'Teilnehmer'}
          value={entryId} onChange={setEntryId}
          options={tournament.competitors.map((entry) => ({ value: entry.entryId, label: entry.name }))} />
      )}
      <FormField id="attempt-value" name="value" label={scoring.field} required autoComplete="off"
        inputMode={scoring.key === 'points' ? 'numeric' : 'text'}
        help={entering === 'enter' ? 'Als Turnierleitung: Der Versuch gilt sofort.' : 'Der Versuch gilt, sobald die Turnierleitung ihn bestätigt.'} />
      {state.kind === 'error' && <Notice kind="error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={busy} onClick={onClose}>Abbrechen</Button>
        <Button type="submit" variant="primary" disabled={busy}>{entering === 'enter' ? 'Eintragen' : 'Melden'}</Button>
      </Actions>
    </form>
  );
}
