'use client';

// Saving an outdated version (domain/edit-version.ts): the dialog that asks what to do, both versions side by side
// for long texts, and the own input kept in view after the newer version was loaded.
import { useEffect, useId, useRef, useState } from 'react';
import { calendarDayKey, formatClock, formatTableTime } from '@/domain/time-format';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { CopyButton } from '@/ui/components/copy-button';
import { Dialog } from '@/ui/components/dialog';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

export type ComparedField = { label: string; theirs: string; mine: string };
export type KeptField = { label: string; value: string };

// Mount it only while there is a conflict. Without `comparison` it asks without showing both versions.
export function VersionConflictDialog({ changedBy, changedAt, comparison, onLoad, onOverwrite, onClose }: {
  changedBy: string | null;
  changedAt: string;
  comparison?: ComparedField[];
  onLoad: () => void;
  onOverwrite: () => void;
  onClose: () => void;
}) {
  const language = useLanguage();
  const texts = useTexts().common.conflict;
  const [now] = useState(() => new Date());
  const time = new Date(changedAt);
  const when = calendarDayKey(time) === calendarDayKey(now)
    ? texts.at(formatClock(language, time)) : texts.on(formatTableTime(language, time));
  // The safe choice has the focus, not the first scrollable column. Runs after the dialog has opened.
  const load = useRef<HTMLButtonElement>(null);
  useEffect(() => { load.current?.focus(); }, []);

  return (
    <Dialog open size={comparison ? 'wide' : 'sm'} title={texts.title(changedBy, when)} onClose={onClose}>
      <p>{texts.intro}</p>
      {comparison && <VersionComparison fields={comparison} />}
      <div className="dialog-actions">
        <Button ref={load} type="button" onClick={onLoad}>{texts.load}</Button>
        <Button type="button" variant="danger" onClick={onOverwrite}>{texts.overwrite}</Button>
      </div>
    </Dialog>
  );
}

export function VersionComparison({ fields }: { fields: ComparedField[] }) {
  const texts = useTexts().common.conflict;
  const id = useId();
  return (
    <div className="version-comparison">
      {(['theirs', 'mine'] as const).map((side) => (
        <section key={side} aria-labelledby={`${id}-${side}`}>
          <h3 id={`${id}-${side}`}>{texts[side]}</h3>
          {/* Scrollable, so it takes the focus for the keyboard. */}
          <dl className="version-column" tabIndex={0} role="group" aria-labelledby={`${id}-${side}`}>
            {fields.map((field) => (
              <div key={field.label}>
                <dt>{field.label}</dt>
                <dd>{field[side]}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

// Takes the focus when it appears, because the control that led here is gone with the dialog. The gallery turns that
// off with `takeFocus`.
export function KeptInput({ fields, onHide, takeFocus = true }: { fields: KeptField[]; onHide: () => void; takeFocus?: boolean }) {
  const texts = useTexts().common.conflict;
  const id = useId();
  const section = useRef<HTMLElement>(null);
  useEffect(() => { if (takeFocus) section.current?.focus(); }, [takeFocus]);
  return (
    <Card ref={section} className="kept-input" tabIndex={-1} title={texts.keptTitle} titleId={`${id}-title`}>
      <p className="form-help">{texts.keptHelp}</p>
      {fields.map((field, index) => (
        <div className="form-field" key={field.label}>
          <label htmlFor={`${id}-${index}`}>{field.label}</label>
          <textarea className="form-input" id={`${id}-${index}`} readOnly rows={field.value.includes('\n') ? 8 : 1} value={field.value} />
        </div>
      ))}
      <div className="kept-input-actions">
        <CopyButton text={fields.map((field) => field.value).join('\n\n')} />
        <Button type="button" variant="ghost" onClick={onHide}>{texts.hide}</Button>
      </div>
    </Card>
  );
}

// The own inputs a form replaced by newer versions; each stays until it is hidden. `onHidden` moves the focus on.
export function useKeptInputs(onHidden: () => void) {
  const [kept, setKept] = useState<{ id: number; fields: KeptField[] }[]>([]);
  const count = useRef(0);
  return {
    keep(fields: KeptField[]) {
      count.current += 1;
      const id = count.current;
      setKept((all) => [...all, { id, fields }]);
    },
    keptInputs: kept.map((entry) => (
      <KeptInput key={entry.id} fields={entry.fields} onHide={() => {
        setKept((all) => all.filter((other) => other.id !== entry.id));
        onHidden();
      }} />
    )),
  };
}
