'use client';

// Accounts from a CSV file in three steps: input, preview, and the credentials that exist only in this view.
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import {
  formatCredentialsCsv, isImportable, maximumImportCharacters, maximumImportRows,
  type ImportedAccount, type ImportPlanRow,
} from '@/domain/participant-import';
import { Button, ButtonLink } from '@/ui/components/button';
import { Chip, Chips } from '@/ui/components/chip';
import { GroupChip } from '@/ui/components/group-chip';
import { Dialog } from '@/ui/components/dialog';
import { Actions } from '@/ui/components/dialog-action';
import { useLeaveGuard } from '@/ui/components/leave-guard';
import { Notice } from '@/ui/components/notice';
import { postForm } from '@/ui/components/post-form';
import { ViewHeader } from '@/ui/components/view-header';
import { ErrorIcon } from '@/ui/icons';
import { adminCrumbs } from './admin-header';

type Result = { partyName: string | null; accounts: ImportedAccount[] };
type Step = { kind: 'input' } | { kind: 'preview'; plan: ImportPlanRow[] } | ({ kind: 'result' } & Result);

const overview = '/admin/participants';

const accountCount = (count: number) => count === 1 ? '1 Konto' : `${count} Konten`;

function send(intent: 'preview' | 'create', csv: string) {
  const form = new FormData();
  form.set('intent', intent);
  form.set('csv', csv);
  return postForm('/admin/api/participants/import', form);
}

export function ParticipantImportView() {
  const [csv, setCsv] = useState('');
  const [step, setStep] = useState<Step>({ kind: 'input' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(step.kind);
  const router = useRouter();

  const unsaved = step.kind === 'result' || csv.trim() !== '';
  useLeaveGuard(unsaved, (go) => setLeaving({ go }));
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  // A new step replaces the button that led to it, so the focus moves to its heading.
  useEffect(() => {
    if (shownStep.current === step.kind) return;
    shownStep.current = step.kind;
    heading.current?.focus();
  }, [step.kind]);

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { ok, data } = await send('preview', csv);
    setBusy(false);
    if (ok) setStep({ kind: 'preview', plan: data.plan as ImportPlanRow[] });
    else setError(data.error ?? 'Die Vorschau ist fehlgeschlagen.');
  }

  async function create() {
    setBusy(true);
    setError(null);
    const { ok, unreachable, data } = await send('create', csv);
    setBusy(false);
    if (ok) {
      setStep({ kind: 'result', ...data as unknown as Result });
      router.refresh();
      return;
    }
    setError(unreachable
      ? 'Vom Server kam keine Antwort. Prüfe in der Teilnehmerliste, ob die Konten angelegt wurden, bevor du es erneut versuchst.'
      : data.error ?? 'Der Import ist fehlgeschlagen.');
    // Something changed since the preview; show which lines are affected now.
    if (data.plan) setStep({ kind: 'preview', plan: data.plan as ImportPlanRow[] });
  }

  return (
    <>
      <ViewHeader crumbs={[...adminCrumbs('participants'), { label: 'Importieren' }]} title="Konten importieren" />
      <div className="import-view">
        {step.kind === 'input' && (
          <InputStep csv={csv} busy={busy} error={error} headingRef={heading}
            onChange={(text) => { setCsv(text); setError(null); }} onError={setError} onSubmit={preview} />
        )}
        {step.kind === 'preview' && (
          <PreviewStep plan={step.plan} busy={busy} error={error} headingRef={heading}
            onBack={() => { setStep({ kind: 'input' }); setError(null); }} onCreate={() => void create()} />
        )}
        {step.kind === 'result' && <ResultStep {...step} headingRef={heading} />}
      </div>
      <Dialog open={leaving !== null} title="Import verlassen" size="sm" onClose={() => setLeaving(null)}>
        <p>
          {step.kind === 'result'
            ? 'Die Passwörter werden nicht noch einmal angezeigt. Hast du sie gedruckt oder gespeichert?'
            : 'Deine Eingabe geht verloren.'}
        </p>
        <Actions>
          <Button type="button" onClick={() => setLeaving(null)}>Hier bleiben</Button>
          <Button type="button" variant="danger" onClick={() => leaving?.go()}>Verlassen</Button>
        </Actions>
      </Dialog>
    </>
  );
}

type HeadingRef = React.RefObject<HTMLHeadingElement | null>;

function StepHeading({ headingRef, children }: { headingRef: HeadingRef; children: string }) {
  return <h2 className="import-step" ref={headingRef} tabIndex={-1}>{children}</h2>;
}

function InputStep({ csv, busy, error, headingRef, onChange, onError, onSubmit }: {
  csv: string; busy: boolean; error: string | null; headingRef: HeadingRef;
  onChange: (text: string) => void; onError: (message: string) => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    // So that choosing the same file again reads it again.
    const reset = () => { input.value = ''; };
    if (!file) return;
    // A character takes up to four bytes in UTF-8.
    if (file.size > maximumImportCharacters * 4) {
      reset();
      onError(`Die Datei ist zu groß. Importiere höchstens ${maximumImportRows} Zeilen auf einmal.`);
      return;
    }
    try {
      onChange(await file.text());
    } catch {
      onError('Die Datei konnte nicht gelesen werden.');
    }
    reset();
  }

  return (
    <form className="import-form" onSubmit={onSubmit}>
      <StepHeading headingRef={headingRef}>1. Datei oder Text</StepHeading>
      <p id="import-format" className="form-help">
        Die erste Zeile nennt die Spalten <code>Vorname</code> und <code>Nachname</code>, bei Bedarf auch{' '}
        <code>Platz</code> und <code>Gruppen</code> (mehrere Gruppen mit Komma getrennt). Als Trennzeichen gelten{' '}
        <code>;</code> oder <code>,</code>. UTF-8, höchstens {maximumImportRows} Zeilen.
      </p>
      <div>
        <Button type="button" onClick={() => fileInput.current?.click()}>CSV-Datei wählen</Button>
        <input ref={fileInput} type="file" accept=".csv,text/csv" hidden aria-label="CSV-Datei" onChange={(event) => void chooseFile(event)} />
      </div>
      <div className="form-field">
        <label htmlFor="import-csv">CSV-Text</label>
        <textarea className="form-input import-text" id="import-csv" rows={12} spellCheck={false} required value={csv}
          placeholder={'Vorname;Nachname;Platz;Gruppen\nTina;Berger;B12;Orga'}
          aria-describedby={error ? 'import-format import-error' : 'import-format'}
          onChange={(event) => onChange(event.target.value)} />
      </div>
      {error && <Notice kind="error" id="import-error">{error}</Notice>}
      <div className="import-actions">
        <ButtonLink variant="ghost" href={overview}>Abbrechen</ButtonLink>
        <Button variant="primary" type="submit" disabled={busy}>{busy ? 'Wird geprüft…' : 'Vorschau'}</Button>
      </div>
    </form>
  );
}

function PreviewStep({ plan, busy, error, headingRef, onBack, onCreate }: {
  plan: ImportPlanRow[]; busy: boolean; error: string | null; headingRef: HeadingRef; onBack: () => void; onCreate: () => void;
}) {
  const faulty = plan.filter((row) => row.errors.length > 0).length;
  const importable = isImportable(plan);
  return (
    <>
      <StepHeading headingRef={headingRef}>2. Vorschau</StepHeading>
      <p id="import-summary" className="import-summary" role="status">
        {importable
          ? `${accountCount(plan.length)} ${plan.length === 1 ? 'wird' : 'werden'} angelegt.`
          : `${faulty} von ${plan.length} Zeilen ${faulty === 1 ? 'ist' : 'sind'} fehlerhaft. Korrigiere sie, dann lassen sich die Konten anlegen.`}
      </p>
      <div className="table-scroll">
        <table className="data-table data-table-cards">
          <caption className="visually-hidden">Vorschau des Imports</caption>
          <thead>
            <tr>
              <th scope="col">Zeile</th><th scope="col">Name</th><th scope="col">Platz</th><th scope="col">Gruppen</th>
              <th scope="col">Nickname oder Fehler</th>
            </tr>
          </thead>
          <tbody>
            {plan.map((row) => (
              <tr key={row.line}>
                <th scope="row"><span className="import-line-label">Zeile </span>{row.line}</th>
                <td data-label="Name">{`${row.firstName} ${row.lastName}`.trim()}</td>
                <td data-label="Platz">{row.seat}</td>
                <td data-label="Gruppen">{row.groups.length > 0 && (
                  <Chips label={`Gruppen in Zeile ${row.line}`}>
                    {row.groups.map(({ name, color }) => color === null
                      ? <Chip key={name}>{name}</Chip>
                      : <GroupChip key={name} color={color}>{name}</GroupChip>)}
                  </Chips>
                )}</td>
                {row.nickname !== null
                  ? <td data-label="Nickname">{row.nickname}</td>
                  : (
                    <td data-label="Fehler">
                      <p className="form-error"><ErrorIcon /><span>{row.errors.join(' · ')}</span></p>
                    </td>
                  )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      <div className="import-actions">
        <Button variant="ghost" type="button" disabled={busy} onClick={onBack}>Zurück</Button>
        <Button variant="primary" type="button" disabled={busy || !importable} aria-describedby="import-summary" onClick={onCreate}>
          {busy ? 'Wird angelegt…' : 'Anlegen'}
        </Button>
      </div>
    </>
  );
}

function saveCsv(accounts: ImportedAccount[]) {
  const url = URL.createObjectURL(new Blob([formatCredentialsCsv(accounts)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'zugangsdaten.csv';
  link.click();
  // Revoking at once would cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function ResultStep({ partyName, accounts, headingRef }: Result & { headingRef: HeadingRef }) {
  return (
    <>
      <StepHeading headingRef={headingRef}>3. Zugangsdaten</StepHeading>
      <Notice kind="success">
        {accountCount(accounts.length)} angelegt. Die Passwörter werden nur jetzt angezeigt: Drucke die Zugangszettel
        oder speichere die Liste.
      </Notice>
      <div className="import-actions">
        <ButtonLink variant="ghost" href={overview}>Zur Teilnehmerliste</ButtonLink>
        <Button type="button" onClick={() => saveCsv(accounts)}>Als CSV speichern</Button>
        <Button variant="primary" type="button" onClick={() => window.print()}>Zugangszettel drucken</Button>
      </div>
      <div className="table-scroll">
        <table className="data-table data-table-cards">
          <caption className="visually-hidden">Angelegte Konten</caption>
          <thead>
            <tr>
              <th scope="col">Name</th><th scope="col">Platz</th><th scope="col">Nickname</th><th scope="col">Passwort</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((account) => (
              <tr key={account.nickname}>
                <th scope="row">{account.firstName} {account.lastName}</th>
                <td data-label="Platz">{account.seat}</td>
                <td data-label="Nickname"><code>{account.nickname}</code></td>
                <td data-label="Passwort"><code>{account.password}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <AccessSlips partyName={partyName} accounts={accounts} />
    </>
  );
}

// Only on paper, one slip per account. Directly in the body, so printing can leave out everything else.
function AccessSlips({ partyName, accounts }: Result) {
  return createPortal(
    <div className="access-slips">
      {accounts.map((account) => (
        <section key={account.nickname} className="access-slip">
          <h2>{partyName ?? 'LANtern'}</h2>
          <dl>
            <dt>Adresse</dt><dd>{window.location.origin}</dd>
            <dt>Nickname</dt><dd><code>{account.nickname}</code></dd>
            <dt>Passwort</dt><dd><code className="access-slip-password">{account.password}</code></dd>
            {account.seat !== null && (<><dt>Platz</dt><dd>{account.seat}</dd></>)}
          </dl>
        </section>
      ))}
    </div>,
    document.body,
  );
}
