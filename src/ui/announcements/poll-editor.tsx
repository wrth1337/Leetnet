'use client';

import { maximumPollOptionLength, maximumPollOptions, maximumPollQuestionLength, minimumPollOptions, type PollForEditor } from '@/domain/polls';
import { Button } from '@/ui/components/button';
import { FormField } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';
import { RepeatableFields } from '@/ui/components/repeatable-fields';
import { useTexts } from '@/ui/i18n/language-provider';

// What the fields of the editor hold. `endsAt` is a datetime-local value, empty for no end.
export type PollDraft = { question: string; options: string[]; multiple: boolean; endsAt: string };

const emptyPollDraft: PollDraft = { question: '', options: ['', ''], multiple: false, endsAt: '' };

export const draftOfPoll = (poll: PollForEditor | null): PollDraft | null =>
  poll && { question: poll.question, options: poll.options, multiple: poll.multiple, endsAt: poll.endsAt ?? '' };

// One comparable value, so that "unchanged" is told from "changed" however often the fields were touched.
export const pollKey = (draft: PollDraft | null) => (draft ? JSON.stringify(draft) : 'none');

// The poll section of the announcement editor. With a vote cast, question and answers are shown as text and only the end
// can change; "Close" ends the poll at once. The poll is saved together with the announcement.
export function PollEditor({ draft, onChange, locked, ended, canClose, closing, onClose, failure }: {
  draft: PollDraft | null;
  onChange: (draft: PollDraft | null) => void;
  locked: boolean;
  ended: boolean;
  // A saved poll without unsaved changes to it: only then can it be closed.
  canClose: boolean;
  closing: boolean;
  onClose: () => void;
  failure: string | null;
}) {
  const texts = useTexts().content.editor.poll;
  if (!draft) {
    return <div className="poll-editor"><Button type="button" onClick={() => onChange(emptyPollDraft)}>{texts.add}</Button></div>;
  }
  const change = (part: Partial<PollDraft>) => onChange({ ...draft, ...part });
  return (
    <fieldset className="poll-editor" aria-describedby="poll-help">
      <legend>{texts.legend}</legend>
      {locked ? (
        <>
          <Notice kind="info">{texts.locked}</Notice>
          <p className="poll-question">{draft.question}</p>
          <ol className="poll-fixed-options">{draft.options.map((option, index) => <li key={index}>{option}</li>)}</ol>
        </>
      ) : (
        <>
          <FormField id="poll-question" label={texts.question} type="text" value={draft.question} maxLength={maximumPollQuestionLength}
            onChange={(event) => change({ question: event.target.value })} />
          <RepeatableFields id="poll-option" legend={texts.options} values={draft.options} onChange={(options) => change({ options })}
            min={minimumPollOptions} max={maximumPollOptions} maxLength={maximumPollOptionLength} label={texts.option}
            removeLabel={texts.removeOption} addLabel={texts.addOption} />
          <label className="poll-multiple">
            <input type="checkbox" checked={draft.multiple} onChange={(event) => change({ multiple: event.target.checked })} />
            {texts.multiple}
          </label>
        </>
      )}
      <FormField id="poll-ends-at" label={texts.endsAt} type="datetime-local" value={draft.endsAt} help={texts.endsHelp}
        onChange={(event) => change({ endsAt: event.target.value })} />
      <p id="poll-help" className="form-help">{locked ? texts.helpLocked : texts.help}</p>
      {ended && <Notice kind="info">{texts.closed}</Notice>}
      {failure && <Notice kind="error">{failure}</Notice>}
      <div className="poll-actions">
        {!locked && <Button type="button" variant="ghost" onClick={() => onChange(null)}>{texts.remove}</Button>}
        {locked && !ended && <Button type="button" disabled={!canClose || closing} onClick={onClose}>{texts.close}</Button>}
      </div>
      {locked && !ended && !canClose && <p className="form-help">{texts.unsavedClose}</p>}
    </fieldset>
  );
}
