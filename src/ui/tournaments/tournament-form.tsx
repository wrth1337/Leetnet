'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { rebaseFields, versionConflictReason, type VersionConflict } from '@/domain/edit-version';
import { parseBerlinLocalTime } from '@/domain/schedule';
import { characterCount, normalizeLineBreaks } from '@/domain/text';
import { formatTableTime } from '@/domain/time-format';
import { advancingOptions, groupCounts } from '@/domain/tournament-groups';
import { maximumAttemptLimit, scorings } from '@/domain/tournament-leaderboard';
import {
  entryKinds, maximumGameModeLength, maximumRulesLength, maximumTournamentLocationLength, maximumTournamentTitleLength,
  participantLimits, substitutesRange, teamSizeRange, tournamentDraft, tournamentFormats, type TournamentDetail,
  type TournamentDraft, type TournamentFormat,
} from '@/domain/tournaments';
import { Button } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { Actions } from '@/ui/components/dialog-action';
import { FormField } from '@/ui/components/form';
import { useLeaveGuard } from '@/ui/components/leave-guard';
import { Notice } from '@/ui/components/notice';
import { postForm } from '@/ui/components/post-form';
import { Select } from '@/ui/components/select';
import { useKeptInputs, VersionConflictDialog } from '@/ui/components/version-conflict';
import { ViewHeader } from '@/ui/components/view-header';
import { ErrorIcon } from '@/ui/icons';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

// What a new tournament starts with. The maximum is left open: its default depends on the system.
const newDraft: TournamentDraft = {
  title: '', format: tournamentFormats[0].key, entryKind: 'solo', maxParticipants: '', startsAt: '',
  registrationClosesAt: '', location: '', gameMode: '', rules: '', teamSize: '', substitutes: '', thirdPlace: '',
  groupCount: String(groupCounts[0]), advancing: '2', scoring: scorings[0].key, attemptLimit: '3',
};

// Creates a tournament, or edits `tournament`.
export function TournamentForm({ tournament }: { tournament?: TournamentDetail }) {
  const router = useRouter();
  const language = useLanguage();
  const allTexts = useTexts();
  const texts = allTexts.tournaments.form;
  const labels = allTexts.tournaments.labels;
  // What the fields were filled from: the version the server is asked to change.
  const [base, setBase] = useState(() => ({
    draft: tournament ? tournamentDraft(tournament) : newDraft, version: tournament?.version,
  }));
  // The fields are filled anew, by remounting them, when a newer version replaces what was typed.
  const [filled, setFilled] = useState(() => ({ values: base.draft, key: 0 }));
  const { values } = filled;
  const [format, setFormat] = useState<TournamentFormat>(values.format);
  const [groupCount, setGroupCount] = useState(values.groupCount);
  const [advancing, setAdvancing] = useState(values.advancing);
  const grouped = format === 'groups';
  const leaderboard = format === 'leaderboard';
  const [scoring, setScoring] = useState<string>(values.scoring);
  const [attemptLimit, setAttemptLimit] = useState(values.attemptLimit);
  const [entryKind, setEntryKind] = useState<string>(values.entryKind);
  const [rules, setRules] = useState(values.rules);
  const [conflict, setConflict] = useState<VersionConflict<TournamentDraft> | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const { keep, keptInputs } = useKeptInputs(() => saveButton.current?.focus());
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
  const maxHelp = started ? texts.fixedFromStart : leaderboard ? texts.noLimit
    : format === 'knockout' ? undefined : texts.range(limits.minimum, limits.maximum);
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

  async function save(sent: FormData, version: number | undefined) {
    if (tournament) {
      sent.set('intent', 'update');
      sent.set('version', String(version));
    }
    setSaving(true);
    setError(null);
    const { ok, data } = await postForm(tournament ? `/tournaments/${tournament.id}/actions` : '/tournaments/items', sent);
    if (ok) {
      setDirty(false);
      setTarget(tournament ? back : `/tournaments/${String(data.id)}`);
      return;
    }
    setSaving(false);
    if (data.reason === versionConflictReason) setConflict(data as unknown as VersionConflict<TournamentDraft>);
    else setError({ message: data.error ?? texts.saveFailed, field: data.reason });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(new FormData(event.currentTarget), base.version);
  }

  // What the fields hold now. A field the chosen system does not show keeps what was loaded.
  function typed(): TournamentDraft {
    const sent = new FormData(form.current!);
    const shown = format !== 'round_robin' && !leaderboard;
    return Object.fromEntries(Object.entries(base.draft).map(([key, loaded]) =>
      [key, sent.has(key) ? String(sent.get(key)).replaceAll('\r\n', '\n') : key === 'thirdPlace' && shown ? '' : loaded],
    )) as TournamentDraft;
  }

  function fill(next: TournamentDraft) {
    setFilled((current) => ({ values: next, key: current.key + 1 }));
    setFormat(next.format);
    setGroupCount(next.groupCount);
    setAdvancing(next.advancing);
    setScoring(next.scoring);
    setAttemptLimit(next.attemptLimit);
    setEntryKind(next.entryKind);
    setRules(next.rules);
  }

  // A value as the form spells it, not as it is sent.
  function spelled(key: keyof TournamentDraft, value: string): string {
    if (key === 'format') return labels.formats[value as TournamentFormat];
    if (key === 'entryKind') return labels.entryKinds[value as keyof typeof labels.entryKinds];
    if (key === 'scoring') return labels.scorings[value as keyof typeof labels.scorings].label;
    if (key === 'attemptLimit') return value || texts.unlimited;
    if (key === 'thirdPlace') return value ? '✓' : '–';
    const time = key === 'startsAt' || key === 'registrationClosesAt' ? parseBerlinLocalTime(value) : null;
    return time ? formatTableTime(language, time) : value;
  }

  function loadNewer({ version, current }: VersionConflict<TournamentDraft>) {
    const own = typed();
    const names: Record<keyof TournamentDraft, string> = {
      title: texts.title, format: texts.format, maxParticipants: teams ? texts.maxTeams : texts.maxParticipants,
      groupCount: texts.groups, advancing: texts.advancing, scoring: texts.scoring, attemptLimit: texts.attemptLimit,
      thirdPlace: texts.thirdPlace, entryKind: texts.entryKind, teamSize: texts.teamSize, substitutes: texts.substitutes,
      startsAt: texts.start, registrationClosesAt: texts.deadline, location: texts.location, gameMode: texts.gameMode,
      rules: texts.rules,
    };
    // Only what differs from the newer version is worth keeping.
    keep((Object.keys(names) as (keyof TournamentDraft)[])
      .filter((key) => own[key] !== current[key])
      .map((key) => ({ label: names[key], value: spelled(key, own[key]) })));
    fill(current);
    setBase({ draft: current, version });
    setConflict(null);
    setDirty(false);
  }

  // Saves on top of the version the dialog showed; a third save in between is asked about again.
  async function overwrite({ version, current }: VersionConflict<TournamentDraft>) {
    const next = rebaseFields(typed(), base.draft, current);
    fill(next);
    setBase({ draft: current, version });
    setConflict(null);
    const sent = new FormData();
    for (const [key, value] of Object.entries(next)) sent.set(key, value);
    await save(sent, version);
  }

  const errorOf = (...fields: string[]) => (error?.field && fields.includes(error.field) ? error.message : undefined);
  const knownField = error?.field !== undefined
    && ['title', 'group-count', 'advancing', 'team-size', 'substitutes', 'max', 'start', 'deadline', 'deadline-after-start', 'location', 'game-mode', 'rules'].includes(error.field);

  return (
    <>
      <ViewHeader title={tournament ? texts.editTitle : texts.createTitle}
        crumbs={[
          { label: texts.crumbList, href: '/tournaments' },
          ...(tournament ? [{ label: tournament.title, href: back }] : []),
          { label: tournament ? texts.crumbEdit : texts.crumbNew },
        ]} />
      {keptInputs}
      <form key={filled.key} ref={form} className="tournament-form" onSubmit={submit} onChange={() => setDirty(true)} noValidate>
        <FormField id="tournament-title" name="title" label={texts.title} type="text" defaultValue={values.title}
          maxLength={maximumTournamentTitleLength} required error={errorOf('title')} />
        <div className="tournament-fields">
          <Select id="tournament-format" name="format" label={texts.format} value={format} disabled={started}
            help={started ? texts.fixedFromStart : undefined}
            options={tournamentFormats.map(({ key }) => ({ value: key, label: labels.formats[key] }))}
            onChange={(value) => { setFormat(value as TournamentFormat); setDirty(true); }} />
          <FormField key={leaderboard ? 'optional' : 'required'} id="tournament-max" name="maxParticipants"
            label={`${teams ? texts.maxTeams : texts.maxParticipants}${leaderboard ? texts.optional : ''}`}
            type="number" min={limits.minimum} max={limits.maximum}
            defaultValue={values.maxParticipants || (leaderboard ? '' : '16')} required={!leaderboard}
            readOnly={started} help={maxHelp}
            error={errorOf('max')} />
        </div>
        {grouped && (
          <div className="tournament-fields">
            <Select id="tournament-group-count" name="groupCount" label={texts.groups} value={groupCount} disabled={started}
              options={groupCounts.map((count) => ({ value: String(count), label: texts.groupCountOption(count) }))}
              onChange={(value) => { setGroupCount(value); setDirty(true); }} />
            <Select id="tournament-advancing" name="advancing" label={texts.advancing} value={advancing}
              disabled={started}
              options={advancingOptions.map(({ key, text }) => ({ value: String(key), label: labels.advancing[text === 'one' ? 'one' : 'two'] }))}
              onChange={(value) => { setAdvancing(value); setDirty(true); }} />
          </div>
        )}
        {leaderboard && (
          <div className="tournament-fields">
            <Select id="tournament-scoring" name="scoring" label={texts.scoring} value={scoring} disabled={started}
              help={started ? texts.fixedFromStart : undefined}
              options={scorings.map(({ key }) => ({ value: key, label: labels.scorings[key].label }))}
              onChange={(value) => { setScoring(value); setDirty(true); }} />
            <Select id="tournament-attempt-limit" name="attemptLimit" label={texts.attemptLimit} value={attemptLimit}
              disabled={started}
              options={[
                ...Array.from({ length: maximumAttemptLimit }, (_, index) => ({ value: String(index + 1), label: String(index + 1) })),
                { value: '', label: texts.unlimited },
              ]}
              onChange={(value) => { setAttemptLimit(value); setDirty(true); }} />
          </div>
        )}
        {format !== 'round_robin' && !leaderboard && <div className="tournament-option">
          <label>
            <input type="checkbox" name="thirdPlace" defaultChecked={values.thirdPlace === 'on'} disabled={started} />
            {texts.thirdPlace}
          </label>
          <p className="form-help">
            {started ? texts.fixedFromStart
              : grouped ? texts.thirdPlaceGrouped : texts.thirdPlaceKnockout}
          </p>
          {/* A disabled box is not sent, so the stored choice travels along. */}
          {started && values.thirdPlace === 'on' && <input type="hidden" name="thirdPlace" value="on" />}
        </div>}
        <div className="tournament-fields">
          <Select id="tournament-entry-kind" name="entryKind" label={texts.entryKind} value={entryKind} disabled={kindLocked}
            help={kindLocked ? texts.kindLocked : undefined}
            options={entryKinds.map(({ key }) => ({ value: key, label: labels.entryKinds[key] }))}
            onChange={(value) => { setEntryKind(value); setDirty(true); }} />
          {teams && (
            <>
              <FormField id="tournament-team-size" name="teamSize" label={texts.teamSize} type="number"
                min={teamSizeRange.minimum} max={teamSizeRange.maximum} defaultValue={values.teamSize || '5'}
                readOnly={kindLocked} required error={errorOf('team-size')} />
              <FormField id="tournament-substitutes" name="substitutes" label={texts.substitutes} type="number"
                min={substitutesRange.minimum} max={substitutesRange.maximum} defaultValue={values.substitutes || '1'}
                readOnly={kindLocked} required error={errorOf('substitutes')} />
            </>
          )}
        </div>
        <div className="tournament-fields">
          <FormField id="tournament-start" name="startsAt" label={texts.start} type="datetime-local"
            defaultValue={values.startsAt} required error={errorOf('start')}
            help={leaderboard ? texts.startHelp : undefined} />
          {!leaderboard && <FormField id="tournament-deadline" name="registrationClosesAt" label={texts.deadline} type="datetime-local"
            defaultValue={values.registrationClosesAt}
            help={texts.deadlineHelp} error={errorOf('deadline', 'deadline-after-start')} />}
        </div>
        <div className="tournament-fields">
          <FormField id="tournament-location" name="location" label={texts.location} type="text"
            defaultValue={values.location} maxLength={maximumTournamentLocationLength} error={errorOf('location')} />
          <FormField id="tournament-mode" name="gameMode" label={texts.gameMode} type="text"
            defaultValue={values.gameMode} maxLength={maximumGameModeLength} help={texts.gameModeHelp}
            error={errorOf('game-mode')} />
        </div>
        <div className="form-field">
          <label htmlFor="tournament-rules">{texts.rules}</label>
          <textarea className="form-input" id="tournament-rules" name="rules" rows={12} value={rules}
            maxLength={maximumRulesLength} aria-invalid={errorOf('rules') ? true : undefined}
            aria-describedby="tournament-rules-help" onChange={(event) => setRules(event.target.value)} />
          <p id="tournament-rules-help" className="form-help">
            {texts.rulesHelp(length, maximumRulesLength)}
          </p>
          {errorOf('rules') && <p className="form-error"><ErrorIcon /><span>{errorOf('rules')}</span></p>}
        </div>
        {error && !knownField && <Notice kind="error">{error.message}</Notice>}
        {error && knownField && <Notice kind="error">{texts.notSaved} {error.message}</Notice>}
        <div className="tournament-form-actions">
          <Button type="button" variant="ghost" disabled={saving}
            onClick={() => (dirty ? setLeaving({ go: () => router.push(back) }) : router.push(back))}>{texts.cancel}</Button>
          <Button ref={saveButton} type="submit" variant="primary" disabled={saving}>
            {saving ? texts.saving : tournament ? texts.save : texts.create}
          </Button>
        </div>
      </form>
      {conflict && (
        <VersionConflictDialog changedBy={conflict.changedBy} changedAt={conflict.changedAt}
          onLoad={() => loadNewer(conflict)} onOverwrite={() => void overwrite(conflict)}
          onClose={() => setConflict(null)} />
      )}
      <Dialog open={leaving !== null} title={texts.discardTitle} size="sm" onClose={() => setLeaving(null)}>
        <p>{texts.discardText}</p>
        <Actions>
          <Button type="button" onClick={() => setLeaving(null)}>{texts.keepEditing}</Button>
          <Button type="button" variant="danger"
            onClick={() => { const go = leaving?.go; setLeaving(null); setDirty(false); if (go) setTimeout(go); }}>
            {texts.discard}
          </Button>
        </Actions>
      </Dialog>
    </>
  );
}
