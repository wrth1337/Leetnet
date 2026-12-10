'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { toBerlinLocalInput } from '@/domain/schedule';
import { characterCount, normalizeLineBreaks } from '@/domain/text';
import { advancingOptions, groupCounts } from '@/domain/tournament-groups';
import { maximumAttemptLimit, scorings } from '@/domain/tournament-leaderboard';
import {
  entryKinds, maximumGameModeLength, maximumRulesLength, maximumTournamentLocationLength, maximumTournamentTitleLength,
  participantLimits, substitutesRange, teamSizeRange, tournamentFormats, type TournamentDetail, type TournamentFormat,
} from '@/domain/tournaments';
import { Button } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { Actions } from '@/ui/components/dialog-action';
import { FormField } from '@/ui/components/form';
import { useLeaveGuard } from '@/ui/components/leave-guard';
import { Notice } from '@/ui/components/notice';
import { postForm } from '@/ui/components/post-form';
import { Select } from '@/ui/components/select';
import { ViewHeader } from '@/ui/components/view-header';
import { ErrorIcon } from '@/ui/icons';

const localInput = (time: string | undefined) => (time ? toBerlinLocalInput(new Date(time)) : '');

// Creates a tournament, or edits `tournament`.
export function TournamentForm({ tournament }: { tournament?: TournamentDetail }) {
  const router = useRouter();
  const [format, setFormat] = useState<TournamentFormat>(tournament?.format ?? tournamentFormats[0].key);
  const [groupCount, setGroupCount] = useState(String(tournament?.groupCount ?? groupCounts[0]));
  const [advancing, setAdvancing] = useState(String(tournament?.advancing ?? 2));
  const grouped = format === 'groups';
  const leaderboard = format === 'leaderboard';
  const [scoring, setScoring] = useState<string>(tournament?.scoring ?? scorings[0].key);
  const [attemptLimit, setAttemptLimit] = useState(tournament ? String(tournament.attemptLimit ?? '') : '3');
  const [entryKind, setEntryKind] = useState<string>(tournament?.entryKind ?? 'solo');
  const [rules, setRules] = useState(tournament?.rules ?? '');
  // Who takes part is fixed once somebody does.
  const kindLocked = tournament !== undefined && (tournament.entryCount > 0 || tournament.teams.length > 0);
  const teams = entryKind === 'team';
  // The system and its settings are fixed from the start on.
  const started = Boolean(tournament?.startedAt);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  // `field` is the input the server rejected; without it the message stands above the buttons.
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  const back = tournament ? `/tournaments/${tournament.id}` : '/tournaments';
  const limits = participantLimits(format, Number(groupCount));
  const maxHelp = started ? 'Steht ab dem Start fest.' : leaderboard ? 'Leer: keine Grenze.'
    : format === 'knockout' ? undefined : `${limits.minimum} bis ${limits.maximum}`;
  const length = characterCount(normalizeLineBreaks(rules));

  useLeaveGuard(dirty, (go) => setLeaving({ go }));
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // Where to go after saving; it waits until the guard is off.
  const [target, setTarget] = useState<string | null>(null);
  useEffect(() => {
    if (target && !dirty) router.push(target);
  }, [target, dirty, router]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (tournament) form.set('intent', 'update');
    setSaving(true);
    setError(null);
    const { ok, data } = await postForm(tournament ? `/tournaments/${tournament.id}/actions` : '/tournaments/items', form);
    if (ok) {
      setDirty(false);
      setTarget(tournament ? back : `/tournaments/${String(data.id)}`);
      return;
    }
    setSaving(false);
    setError({ message: data.error ?? 'Das Turnier konnte nicht gespeichert werden.', field: data.reason });
  }

  const errorOf = (...fields: string[]) => (error?.field && fields.includes(error.field) ? error.message : undefined);
  const knownField = error?.field !== undefined
    && ['title', 'group-count', 'advancing', 'team-size', 'substitutes', 'max', 'start', 'deadline', 'deadline-after-start', 'location', 'game-mode', 'rules'].includes(error.field);

  return (
    <>
      <ViewHeader title={tournament ? 'Turnier bearbeiten' : 'Turnier anlegen'}
        crumbs={[
          { label: 'Turniere', href: '/tournaments' },
          ...(tournament ? [{ label: tournament.title, href: back }] : []),
          { label: tournament ? 'Bearbeiten' : 'Neues Turnier' },
        ]} />
      <form className="tournament-form" onSubmit={submit} onChange={() => setDirty(true)} noValidate>
        <FormField id="tournament-title" name="title" label="Titel" type="text" defaultValue={tournament?.title}
          maxLength={maximumTournamentTitleLength} required error={errorOf('title')} />
        <div className="tournament-fields">
          <Select id="tournament-format" name="format" label="Turniersystem" value={format} disabled={started}
            help={started ? 'Steht ab dem Start fest.' : undefined}
            options={tournamentFormats.map(({ key, label }) => ({ value: key, label }))}
            onChange={(value) => { setFormat(value as TournamentFormat); setDirty(true); }} />
          <FormField key={leaderboard ? 'optional' : 'required'} id="tournament-max" name="maxParticipants"
            label={`${teams ? 'Höchstzahl der Teams' : 'Höchstzahl der Teilnehmer'}${leaderboard ? ' (optional)' : ''}`}
            type="number" min={limits.minimum} max={limits.maximum}
            defaultValue={tournament?.maxParticipants ?? (leaderboard ? '' : 16)} required={!leaderboard}
            readOnly={started} help={maxHelp}
            error={errorOf('max')} />
        </div>
        {grouped && (
          <div className="tournament-fields">
            <Select id="tournament-group-count" name="groupCount" label="Gruppen" value={groupCount} disabled={started}
              options={groupCounts.map((count) => ({ value: String(count), label: `${count} Gruppen` }))}
              onChange={(value) => { setGroupCount(value); setDirty(true); }} />
            <Select id="tournament-advancing" name="advancing" label="Aus jeder Gruppe kommt weiter" value={advancing}
              disabled={started}
              options={advancingOptions.map(({ key, label }) => ({ value: String(key), label }))}
              onChange={(value) => { setAdvancing(value); setDirty(true); }} />
          </div>
        )}
        {leaderboard && (
          <div className="tournament-fields">
            <Select id="tournament-scoring" name="scoring" label="Wertung" value={scoring} disabled={started}
              help={started ? 'Steht ab dem Start fest.' : undefined}
              options={scorings.map(({ key, label }) => ({ value: key, label }))}
              onChange={(value) => { setScoring(value); setDirty(true); }} />
            <Select id="tournament-attempt-limit" name="attemptLimit" label="Versuche je Teilnehmer" value={attemptLimit}
              disabled={started}
              options={[
                ...Array.from({ length: maximumAttemptLimit }, (_, index) => ({ value: String(index + 1), label: String(index + 1) })),
                { value: '', label: 'Unbegrenzt' },
              ]}
              onChange={(value) => { setAttemptLimit(value); setDirty(true); }} />
          </div>
        )}
        {format !== 'round_robin' && !leaderboard && <div className="tournament-option">
          <label>
            <input type="checkbox" name="thirdPlace" defaultChecked={tournament?.thirdPlace} disabled={started} />
            Spiel um Platz 3
          </label>
          <p className="form-help">
            {started ? 'Steht ab dem Start fest.'
              : grouped ? 'Wird ab 4 Qualifizierten gespielt.' : 'Wird ab 4 Teilnehmern gespielt.'}
          </p>
          {/* A disabled box is not sent, so the stored choice travels along. */}
          {started && tournament?.thirdPlace && <input type="hidden" name="thirdPlace" value="on" />}
        </div>}
        <div className="tournament-fields">
          <Select id="tournament-entry-kind" name="entryKind" label="Teilnahme" value={entryKind} disabled={kindLocked}
            help={kindLocked ? 'Steht fest, sobald jemand dabei ist.' : undefined}
            options={entryKinds.map(({ key, label }) => ({ value: key, label }))}
            onChange={(value) => { setEntryKind(value); setDirty(true); }} />
          {teams && (
            <>
              <FormField id="tournament-team-size" name="teamSize" label="Spieler je Team" type="number"
                min={teamSizeRange.minimum} max={teamSizeRange.maximum} defaultValue={tournament?.teamSize ?? 5}
                readOnly={kindLocked} required error={errorOf('team-size')} />
              <FormField id="tournament-substitutes" name="substitutes" label="Ersatzspieler" type="number"
                min={substitutesRange.minimum} max={substitutesRange.maximum} defaultValue={tournament?.substitutes ?? 1}
                readOnly={kindLocked} required error={errorOf('substitutes')} />
            </>
          )}
        </div>
        <div className="tournament-fields">
          <FormField id="tournament-start" name="startsAt" label="Beginn" type="datetime-local"
            defaultValue={localInput(tournament?.startsAt)} required error={errorOf('start')}
            help={leaderboard ? 'Ab dann können Versuche gemeldet werden. Anmelden geht bis zum Abschluss.' : undefined} />
          {!leaderboard && <FormField id="tournament-deadline" name="registrationClosesAt" label="Anmeldeschluss (optional)" type="datetime-local"
            // A deadline equal to the start is the default, so it follows a moved start.
            defaultValue={tournament && tournament.registrationClosesAt !== tournament.startsAt
              ? localInput(tournament.registrationClosesAt) : ''}
            help="Leer: Anmelden geht bis zum Beginn." error={errorOf('deadline', 'deadline-after-start')} />}
        </div>
        <div className="tournament-fields">
          <FormField id="tournament-location" name="location" label="Ort (optional)" type="text"
            defaultValue={tournament?.location ?? ''} maxLength={maximumTournamentLocationLength} error={errorOf('location')} />
          <FormField id="tournament-mode" name="gameMode" label="Spielmodus (optional)" type="text"
            defaultValue={tournament?.gameMode ?? ''} maxLength={maximumGameModeLength} help="Zum Beispiel „Best of 3“."
            error={errorOf('game-mode')} />
        </div>
        <div className="form-field">
          <label htmlFor="tournament-rules">Infos und Regeln (optional)</label>
          <textarea className="form-input" id="tournament-rules" name="rules" rows={12} value={rules}
            maxLength={maximumRulesLength} aria-invalid={errorOf('rules') ? true : undefined}
            aria-describedby="tournament-rules-help" onChange={(event) => setRules(event.target.value)} />
          <p id="tournament-rules-help" className="form-help">
            **fett**, *kursiv*, [Text](https://…) und Listen mit „- “ · {length} / {maximumRulesLength} Zeichen
          </p>
          {errorOf('rules') && <p className="form-error"><ErrorIcon /><span>{errorOf('rules')}</span></p>}
        </div>
        {error && !knownField && <Notice kind="error">{error.message}</Notice>}
        {error && knownField && <Notice kind="error">Das Turnier wurde nicht gespeichert. {error.message}</Notice>}
        <div className="tournament-form-actions">
          <Button type="button" variant="ghost" disabled={saving}
            onClick={() => (dirty ? setLeaving({ go: () => router.push(back) }) : router.push(back))}>Abbrechen</Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Wird gespeichert…' : tournament ? 'Speichern' : 'Anlegen'}
          </Button>
        </div>
      </form>
      <Dialog open={leaving !== null} title="Änderungen verwerfen?" size="sm" onClose={() => setLeaving(null)}>
        <p>Es gibt ungespeicherte Änderungen. Wenn du die Seite verlässt, gehen sie verloren.</p>
        <Actions>
          <Button type="button" onClick={() => setLeaving(null)}>Weiter bearbeiten</Button>
          <Button type="button" variant="danger"
            onClick={() => { const go = leaving?.go; setLeaving(null); setDirty(false); if (go) setTimeout(go); }}>
            Verwerfen
          </Button>
        </Actions>
      </Dialog>
    </>
  );
}
