'use client';

import { useState, type FormEvent, type MouseEvent, type Ref } from 'react';
import { correctionProblem } from '@/domain/tournament-corrections';
import { describeMatches } from '@/domain/tournament-matches';
import { maximumScore, matchState, matchStateLabel, parseScore, type Side } from '@/domain/tournament-knockout';
import { actingSide, matchActions, maximumDisputeReasonLength } from '@/domain/tournament-results';
import type { TournamentDetail, TournamentMatch, TournamentState } from '@/domain/tournaments';
import { formatExactTime } from '@/domain/time-format';
import { Button } from '@/ui/components/button';
import { DetailPanel } from '@/ui/components/detail-panel';
import { Dialog } from '@/ui/components/dialog';
import { lazyDialog } from '@/ui/components/lazy-dialog';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { FormField } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';
import { PersonLink } from '@/ui/components/person-link';
import { postForm } from '@/ui/components/post-form';
import { StatusDot } from '@/ui/components/status-dot';
import { changeForm, previewChange, type TreeChange } from './tree-change';
import { startTime } from './start-time';
import type { Language } from '@/domain/i18n/languages';
import type { Texts } from '@/domain/i18n/texts';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

const DependentsDialog = lazyDialog(() => import('./dependents-dialog').then((m) => m.DependentsDialog), (props) => props.change !== null);

const by = (language: Language, texts: Texts['tournamentsPlay']['match'], person: { id: string; nickname: string }, time: string) => {
  const text = texts.by(person.nickname, formatExactTime(language, new Date(time)));
  return <>{text.before}<PersonLink id={person.id}>{text.person}</PersonLink>{text.after}</>;
};

// One match: round, state, score, what was reported, what the reading account can do and both line-ups.
export function MatchPanel({ tournament, match, viewerId, state, canManage, now, headingRef, back, onClose, onChanged }: {
  tournament: TournamentDetail;
  match: TournamentMatch;
  viewerId: string;
  state: TournamentState;
  canManage: boolean;
  now: number;
  headingRef: Ref<HTMLHeadingElement>;
  back: { href: string; onClick: (event: MouseEvent<HTMLAnchorElement>) => void };
  onClose: () => void;
  onChanged: () => void;
}) {
  const language = useLanguage();
  const allTexts = useTexts();
  const texts = allTexts.tournamentsPlay.match;
  const bracket = describeMatches(tournament, tournament.matches, tournament.entryCount, allTexts.tournaments);
  const current = tournament.matches.find((entry) => entry.id === match.id)!;
  const currentState = matchState(current);
  const label = matchStateLabel(currentState, allTexts.tournaments);
  const time = bracket.timeOf(current);
  const grouped = current.group !== null;
  const { report } = current;
  const side = actingSide(current, tournament.competitors, viewerId);
  const actions = matchActions(state, current, side, canManage);
  const [home, away] = [bracket.nameOf(current, 'home'), bracket.nameOf(current, 'away')];
  const properties = [
    { term: texts.round, value: bracket.roundNameOf(current) },
    ...(time ? [{ term: texts.start, value: startTime(language, time, now) }] : []),
    ...(current.homeScore === null ? [] : [{ term: texts.score, value: `${current.homeScore} : ${current.awayScore}` }]),
    ...(current.walkover ? [{
      term: texts.result,
      value: current.walkover === 'none' ? texts.noWinner : texts.walkoverFor(current.walkover === 'home' ? home : away),
    }] : []),
    ...(report ? [{
      term: texts.reportedTerm,
      value: <>{current.homeScore === null && `${report.homeScore} : ${report.awayScore} `}{by(language, texts, report.reporter, report.reportedAt)}</>,
    }] : []),
    ...(report?.dispute ? [{
      term: texts.dispute,
      value: <>{by(language, texts, report.dispute.by, report.dispute.at)}{report.dispute.reason && <><br />„{report.dispute.reason}“</>}</>,
    }] : []),
    // A result with a report was confirmed by the other side; a leader's entry has none.
    ...(current.decidedBy && !current.walkover ? [{ term: report ? texts.confirmed : texts.entered, value: by(language, texts, current.decidedBy, current.decidedAt!) }] : []),
  ];
  const title = texts.title(bracket.numberOf(current), home, away);

  // Kept with its match: after a rejected action the panel shows the new state together with the reason.
  const [failure, setFailure] = useState<{ matchId: string; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [disputing, setDisputing] = useState<{ matchId: string; revision: number } | null>(null);
  const [correcting, setCorrecting] = useState<Extract<TreeChange, { kind: 'correct' }> | null>(null);

  async function send(form: FormData) {
    form.set('matchId', current.id);
    setSaving(true);
    setFailure(null);
    const { ok, data } = await postForm(`/tournaments/${tournament.id}/actions`, form);
    setSaving(false);
    if (!ok) setFailure({ matchId: current.id, message: data.error ?? texts.saveFailed });
    onChanged();
    return data.reason;
  }

  // A correction that costs another match its report or result asks first.
  async function correct(entered: FormData) {
    const [homeScore, awayScore] = [parseScore(entered.get('homeScore')), parseScore(entered.get('awayScore'))];
    // The server says what is wrong with it.
    if (correctionProblem(state, current, homeScore, awayScore)) {
      await send(entered);
      return;
    }
    const change = { kind: 'correct', matchId: current.id, homeScore: homeScore!, awayScore: awayScore! } as const;
    const { dependents } = previewChange(tournament, change);
    setFailure(null);
    if (dependents.length > 0) setCorrecting(change);
    else if (await send(changeForm(change, dependents)) === 'dependents-changed') {
      setFailure(null);
      setCorrecting(change);
    }
  }

  function confirm() {
    const form = intentForm('confirm');
    form.set('revision', String(report!.revision));
    void send(form);
  }

  const isPlayerTurn = actions.some((action) => action !== 'enter');
  return (
    <DetailPanel title={title} status={<StatusDot tone={label.tone}>{label.text}</StatusDot>} properties={properties}
      headingRef={headingRef} back={back} onClose={onClose}>
      {failure?.matchId === current.id && <Notice kind="error">{failure.message}</Notice>}
      {actions.includes('confirm') && (
        <section className="result-form" aria-labelledby="result-answer">
          <h3 id="result-answer">{texts.isRight}</h3>
          <p className="result-claim">{home} <strong>{report!.homeScore} : {report!.awayScore}</strong> {away}</p>
          <div className="result-buttons">
            <Button type="button" variant="primary" disabled={saving} onClick={confirm}>{texts.confirm}</Button>
            <Button type="button" disabled={saving}
              onClick={() => setDisputing({ matchId: current.id, revision: report!.revision })}>{texts.disputeButton}</Button>
          </div>
        </section>
      )}
      {side && currentState === 'reported' && report!.side === side && (
        <p className="form-help">{texts.otherMustConfirm}</p>
      )}
      {side && currentState === 'disputed' && (
        <p className="form-help">
          {report!.side === side
            ? texts.otherDisputes
            : texts.youDisputed}
        </p>
      )}
      {(actions.includes('report') || actions.includes('change')) && (
        <ScoreForm key={`report-${current.id}`} intent="report" home={home} away={away} saving={saving}
          onSend={async (form) => { await send(form); }}
          title={actions.includes('change') ? texts.changeReport : texts.report}
          help={texts.reportHelp}
          initial={actions.includes('change') ? report! : undefined}
          primary={actions.includes('report') || currentState === 'disputed'} />
      )}
      {actions.includes('enter') && (
        <ScoreForm key={`result-${current.id}`} intent="result" home={home} away={away} saving={saving}
          onSend={async (form) => {
            // The report on screen, so one changed in between is not replaced unseen.
            if (report) form.set('revision', String(report.revision));
            await send(form);
          }}
          title={texts.enter}
          help={grouped ? texts.enterGrouped : texts.enterKnockout}
          primary={!isPlayerTurn} />
      )}
      {actions.includes('correct') && (
        <ScoreForm key={`correct-${current.id}-${current.homeScore}-${current.awayScore}`} intent="correct" home={home}
          away={away} saving={saving} onSend={correct} title={texts.correct} initial={{
            homeScore: current.homeScore!, awayScore: current.awayScore!,
          }}
          help={grouped && tournament.format === 'round_robin' ? texts.correctTable : texts.correctTree}
          primary={false} />
      )}
      {(['home', 'away'] as Side[]).map((which) => {
        const competitor = bracket.competitorOf(which === 'home' ? current.homeEntryId : current.awayEntryId);
        if (!competitor) return null;
        return (
          <section key={which} className="match-lineup" aria-label={texts.lineup(competitor.name)}>
            <h3>{competitor.name}</h3>
            {competitor.withdrawn && <StatusDot tone="warning">{texts.droppedOut}</StatusDot>}
            <ul>
              {competitor.members.map((member) => (
                <li key={member.accountId}>
                  <PersonLink id={member.accountId}>{member.nickname}</PersonLink>
                  {member.seat !== null && <span>{texts.seat(member.seat)}</span>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <Dialog open={disputing?.matchId === current.id} title={texts.disputeTitle} size="sm" onClose={() => setDisputing(null)}>
        {disputing && (
          <DisputeForm tournamentId={tournament.id} matchId={disputing.matchId} revision={disputing.revision}
            onClose={() => setDisputing(null)} onChanged={onChanged} />
        )}
      </Dialog>
      <DependentsDialog change={correcting?.matchId === current.id ? correcting : null} tournament={tournament}
        onClose={() => setCorrecting(null)} onChanged={onChanged} />
    </DetailPanel>
  );
}

// Two scores, either reported by a side or entered by a leader.
function ScoreForm({ intent, title, help, home, away, initial, primary, saving, onSend }: {
  intent: 'report' | 'result' | 'correct'; title: string; help: string; home: string; away: string;
  initial?: { homeScore: number; awayScore: number }; primary: boolean; saving: boolean;
  onSend: (form: FormData) => Promise<void>;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set('intent', intent);
    void onSend(form);
  }
  const texts = useTexts().tournamentsPlay.match;
  const field = { type: 'number', inputMode: 'numeric', min: 0, max: maximumScore, required: true } as const;

  return (
    <form className="result-form" onSubmit={submit} noValidate aria-labelledby={`${intent}-title`}>
      <h3 id={`${intent}-title`}>{title}</h3>
      <div className="result-fields">
        <FormField id={`${intent}-home`} name="homeScore" label={home} defaultValue={initial?.homeScore} {...field} />
        <FormField id={`${intent}-away`} name="awayScore" label={away} defaultValue={initial?.awayScore} {...field} />
      </div>
      <p className="form-help">{help}</p>
      <Button type="submit" variant={primary ? 'primary' : undefined} disabled={saving}>{saving ? texts.saving : title}</Button>
    </form>
  );
}

function DisputeForm({ tournamentId, matchId, revision, onClose, onChanged }: {
  tournamentId: string; matchId: string; revision: number; onClose: () => void; onChanged: () => void;
}) {
  const { state, run } = useAction<unknown>(`/tournaments/${tournamentId}/actions`, () => {
    onChanged();
    onClose();
  }, { reload: onChanged });
  const texts = useTexts().tournamentsPlay.match;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set('intent', 'dispute');
    form.set('matchId', matchId);
    form.set('revision', String(revision));
    await run(form);
    // A rejected dispute means the match moved on; behind the dialog it shows the new state.
    onChanged();
  }
  const busy = state.kind === 'saving' || state.kind === 'done';
  return (
    <form onSubmit={submit} noValidate>
      <FormField id="dispute-reason" name="reason" label={texts.reason} maxLength={maximumDisputeReasonLength} />
      {state.kind === 'error' && <Notice kind="error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={busy} onClick={onClose}>{texts.cancel}</Button>
        <Button type="submit" variant="primary" disabled={busy}>{texts.disputeButton}</Button>
      </Actions>
    </form>
  );
}
