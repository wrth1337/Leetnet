'use client';

// Accounts from a CSV file in three steps: input, preview, and the credentials that exist only in this view.
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import {
  formatCredentialsCsv, isImportable, maximumImportCharacters, maximumImportRows,
  type ImportedAccount, type ImportPlanRow,
} from '@/domain/participant-import';
import type { Language } from '@/domain/i18n/languages';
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
import { plural } from '@/domain/i18n/plural';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';
import { adminCrumbs } from './admin-views';

type Result = { partyName: string | null; accounts: ImportedAccount[] };
type Step = { kind: 'input' } | { kind: 'preview'; plan: ImportPlanRow[] } | ({ kind: 'result' } & Result);

const overview = '/admin/participants';

// "3 accounts".
function useAccountCount() {
  const language = useLanguage();
  const forms = useTexts().admin.import.accountCount;
  return (count: number) => plural(language, count, forms)(count);
}

function send(intent: 'preview' | 'create', csv: string) {
  const form = new FormData();
  form.set('intent', intent);
  form.set('csv', csv);
  return postForm('/admin/api/participants/import', form);
}

export function ParticipantImportView() {
  const language = useLanguage();
  const texts = useTexts().admin.import;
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
    else setError(data.error ?? texts.previewFailed);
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
    setError(unreachable ? texts.unreachable : data.error ?? texts.importFailed);
    // Something changed since the preview; show which lines are affected now.
    if (data.plan) setStep({ kind: 'preview', plan: data.plan as ImportPlanRow[] });
  }

  return (
    <>
      <ViewHeader crumbs={[...adminCrumbs(language, 'participants'), { label: texts.crumb }]} title={texts.title} />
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
      <Dialog open={leaving !== null} title={texts.leaveTitle} size="sm" onClose={() => setLeaving(null)}>
        <p>
          {step.kind === 'result'
            ? texts.leaveAfterResult
            : texts.leaveWithInput}
        </p>
        <Actions>
          <Button type="button" onClick={() => setLeaving(null)}>{texts.stay}</Button>
          <Button type="button" variant="danger" onClick={() => leaving?.go()}>{texts.leave}</Button>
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
  const texts = useTexts().admin.import;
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
      onError(texts.file.tooLarge(maximumImportRows));
      return;
    }
    try {
      onChange(await file.text());
    } catch {
      onError(texts.unreadable);
    }
    reset();
  }

  return (
    <form className="import-form" onSubmit={onSubmit}>
      <StepHeading headingRef={headingRef}>{texts.stepInput}</StepHeading>
      <p id="import-format" className="form-help">
        {texts.format(maximumImportRows)}
      </p>
      <div>
        <Button type="button" onClick={() => fileInput.current?.click()}>{texts.chooseFile}</Button>
        <input ref={fileInput} type="file" accept=".csv,text/csv" hidden aria-label={texts.fileLabel} onChange={(event) => void chooseFile(event)} />
      </div>
      <div className="form-field">
        <label htmlFor="import-csv">{texts.textLabel}</label>
        <textarea className="form-input import-text" id="import-csv" rows={12} spellCheck={false} required value={csv}
          placeholder={texts.placeholder}
          aria-describedby={error ? 'import-format import-error' : 'import-format'}
          onChange={(event) => onChange(event.target.value)} />
      </div>
      {error && <Notice kind="error" id="import-error">{error}</Notice>}
      <div className="import-actions">
        <ButtonLink variant="ghost" href={overview}>{texts.cancel}</ButtonLink>
        <Button variant="primary" type="submit" disabled={busy}>{busy ? texts.checking : texts.preview}</Button>
      </div>
    </form>
  );
}

function PreviewStep({ plan, busy, error, headingRef, onBack, onCreate }: {
  plan: ImportPlanRow[]; busy: boolean; error: string | null; headingRef: HeadingRef; onBack: () => void; onCreate: () => void;
}) {
  const language = useLanguage();
  const texts = useTexts().admin.import;
  const faulty = plan.filter((row) => row.errors.length > 0).length;
  const importable = isImportable(plan);
  return (
    <>
      <StepHeading headingRef={headingRef}>{texts.stepPreview}</StepHeading>
      <p id="import-summary" className="import-summary" role="status">
        {importable
          ? plural(language, plan.length, texts.willCreate)(plan.length)
          : plural(language, faulty, texts.faulty)(faulty, plan.length)}
      </p>
      <div className="table-scroll">
        <table className="data-table data-table-cards">
          <caption className="visually-hidden">{texts.previewCaption}</caption>
          <thead>
            <tr>
              <th scope="col">{texts.columns.line}</th><th scope="col">{texts.columns.name}</th><th scope="col">{texts.columns.seat}</th><th scope="col">{texts.columns.groups}</th>
              <th scope="col">{texts.columns.nicknameOrError}</th>
            </tr>
          </thead>
          <tbody>
            {plan.map((row) => (
              <tr key={row.line}>
                <th scope="row"><span className="import-line-label">{texts.line}</span>{row.line}</th>
                <td data-label={texts.columns.name}>{`${row.firstName} ${row.lastName}`.trim()}</td>
                <td data-label={texts.columns.seat}>{row.seat}</td>
                <td data-label={texts.columns.groups}>{row.groups.length > 0 && (
                  <Chips label={texts.groupsInLine(row.line)}>
                    {row.groups.map(({ name, color }) => color === null
                      ? <Chip key={name}>{name}</Chip>
                      : <GroupChip key={name} color={color}>{name}</GroupChip>)}
                  </Chips>
                )}</td>
                {row.nickname !== null
                  ? <td data-label={texts.columns.nickname}>{row.nickname}</td>
                  : (
                    <td data-label={texts.columns.error}>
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
        <Button variant="ghost" type="button" disabled={busy} onClick={onBack}>{texts.back}</Button>
        <Button variant="primary" type="button" disabled={busy || !importable} aria-describedby="import-summary" onClick={onCreate}>
          {busy ? texts.creating : texts.create}
        </Button>
      </div>
    </>
  );
}

function saveCsv(language: Language, fileName: string, accounts: ImportedAccount[]) {
  const url = URL.createObjectURL(new Blob([formatCredentialsCsv(language, accounts)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Revoking at once would cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function ResultStep({ partyName, accounts, headingRef }: Result & { headingRef: HeadingRef }) {
  const language = useLanguage();
  const texts = useTexts().admin.import;
  const accountCount = useAccountCount();
  return (
    <>
      <StepHeading headingRef={headingRef}>{texts.stepResult}</StepHeading>
      <Notice kind="success">
        {texts.created(accountCount(accounts.length))}
      </Notice>
      <div className="import-actions">
        <ButtonLink variant="ghost" href={overview}>{texts.toList}</ButtonLink>
        <Button type="button" onClick={() => saveCsv(language, texts.credentialsFile, accounts)}>{texts.saveCsv}</Button>
        <Button variant="primary" type="button" onClick={() => window.print()}>{texts.print}</Button>
      </div>
      <div className="table-scroll">
        <table className="data-table data-table-cards">
          <caption className="visually-hidden">{texts.createdCaption}</caption>
          <thead>
            <tr>
              <th scope="col">{texts.columns.name}</th><th scope="col">{texts.columns.seat}</th><th scope="col">{texts.columns.nickname}</th><th scope="col">{texts.columns.password}</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((account) => (
              <tr key={account.nickname}>
                <th scope="row">{account.firstName} {account.lastName}</th>
                <td data-label={texts.columns.seat}>{account.seat}</td>
                <td data-label={texts.columns.nickname}><code>{account.nickname}</code></td>
                <td data-label={texts.columns.password}><code>{account.password}</code></td>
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
  const texts = useTexts().admin.import;
  return createPortal(
    <div className="access-slips">
      {accounts.map((account) => (
        <section key={account.nickname} className="access-slip">
          {/* eslint-disable-next-line leetnet/no-untranslated-text -- The product name is the same in every language. */}
          <h2>{partyName ?? 'Leetnet'}</h2>
          <dl>
            <dt>{texts.address}</dt><dd>{window.location.origin}</dd>
            <dt>{texts.columns.nickname}</dt><dd><code>{account.nickname}</code></dd>
            <dt>{texts.columns.password}</dt><dd><code className="access-slip-password">{account.password}</code></dd>
            {account.seat !== null && (<><dt>{texts.columns.seat}</dt><dd>{account.seat}</dd></>)}
          </dl>
        </section>
      ))}
    </div>,
    document.body,
  );
}
