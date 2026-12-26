'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { applyFormat, type FormatKind } from '@/domain/markdown-format';
import { characterCount, normalizeLineBreaks } from '@/domain/text';
import { maximumBodyLength, maximumTitleLength, type ContentKind } from '@/domain/content-input';
import { versionConflictReason, type VersionConflict } from '@/domain/edit-version';
import {
  inputOf, readersKey, rebase, sameAsTyped, savedOf, type ContentEditorState, type ContentInput, type SavedInput,
} from '@/domain/content-conflict';
import { KeptInput, VersionConflictDialog, type ComparedField, type KeptField } from '@/ui/components/version-conflict';
import { Dialog } from '@/ui/components/dialog';
import { Button } from '@/ui/components/button';
import { FormField } from '@/ui/components/form';
import { Markdown } from '@/ui/markdown';
import { Notice } from '@/ui/components/notice';
import { Segmented } from '@/ui/components/segmented';
import { Select } from '@/ui/components/select';
import { ViewHeader, type Crumb } from '@/ui/components/view-header';
import { useLeaveGuard } from '@/ui/components/leave-guard';
import { useRouter } from 'next/navigation';
import { localeOf } from '@/domain/i18n/languages';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';
import { GroupAudienceField } from '@/ui/group-audience-field';
import { usePageImages } from '@/ui/page-image-upload';
import type { PageImageInfo } from '@/domain/page-images';
import { draftOfPoll, PollEditor, pollKey, type PollDraft } from '@/ui/announcements/poll-editor';
import { parseBerlinLocalTime } from '@/domain/schedule';
import { isPollEnded, type PollForEditor } from '@/domain/polls';
import type { GroupColor } from '@/domain/group-colors';

type Message = { kind: 'ok' | 'error'; text: string };

const formatKinds: FormatKind[] = ['bold', 'italic', 'heading', 'list', 'link', 'code'];

// Each kind has its own save entries and detail address; the editor itself is shared.
const kinds = {
  page: { collection: '/pages', createAt: '/pages' },
  announcement: { collection: '/announcements', createAt: '/announcements/create' },
} as const;

// Only the admin editor of a page passes this; without it the assignment to a parent page stays unchanged.
type Hierarchy = { options: { id: string; title: string }[]; parentId: string | null; hasSubpages: boolean; inNavigation: boolean };

// The groups to choose from and those the page or announcement is restricted to.
type Readers = { groups: { id: string; name: string; color: GroupColor }[]; selected: string[] };

export function ContentEditor({ content, kind, crumbs, cancelHref, hierarchy, readers, poll }: {
  // `version` is the one a save changes; a newer one is never overwritten (domain/edit-version).
  content?: { id: string; title: string; body: string; images?: PageImageInfo[]; version?: number };
  kind: ContentKind;
  // The way to the editor in the admin area; the editor appends its own title.
  crumbs?: Crumb[];
  // Where "Cancel" leads; without it the editor returns to the saved page or announcement, or to the home page.
  cancelHref?: string;
  hierarchy?: Hierarchy;
  readers?: Readers;
  // Only the editor of an announcement passes this, and only while polls are switched on; `current` is null without a poll.
  poll?: { current: PollForEditor | null };
}) {
  const language = useLanguage();
  const allTexts = useTexts();
  const texts = allTexts.content;
  const commonTexts = allTexts.common;
  const { collection, createAt } = kinds[kind];
  const kindTexts = texts.editor[kind];
  const documentTitles = kind === 'page' ? texts.pages : texts.announcements;
  const editorModes = [{ value: 'write', label: texts.editor.write }, { value: 'preview', label: texts.editor.preview }] as const;
  const examples = texts.editor.examples;
  const formatExamples: { input: string; result: ReactNode }[] = [
    { input: examples.headingInput, result: examples.headingResult },
    { input: examples.listInput, result: examples.listResult },
    { input: examples.numberedInput, result: examples.numberedResult },
    { input: `**${examples.bold}**`, result: <strong>{examples.bold}</strong> },
    { input: `*${examples.italic}*`, result: <em>{examples.italic}</em> },
    { input: '[Text](https://…)', result: examples.linkResult },
    { input: `\`${examples.code}\``, result: <code>{examples.code}</code> },
    { input: '```', result: examples.codeBlockResult },
  ];
  const [contentId, setContentId] = useState(content?.id);
  const [title, setTitle] = useState(content?.title ?? '');
  const [body, setBody] = useState(content?.body ?? '');
  const [parentId, setParentId] = useState(hierarchy?.parentId ?? '');
  // Saving a page as a subpage removes its menu entry, so the hint below must not outlive that.
  const [inNavigation, setInNavigation] = useState(hierarchy?.inNavigation ?? false);
  const [restricted, setRestricted] = useState((readers?.selected.length ?? 0) > 0);
  const [readerIds, setReaderIds] = useState(readers?.selected ?? []);
  const readerChoice = readersKey(restricted, readerIds);
  const [pollDraft, setPollDraft] = useState<PollDraft | null>(draftOfPoll(poll?.current ?? null));
  const [pollEnded, setPollEnded] = useState(poll?.current?.ended ?? false);
  const [closingPoll, setClosingPoll] = useState(false);
  const [pollFailure, setPollFailure] = useState<string | null>(null);
  // What the server holds; any difference to the fields is an unsaved change.
  const [saved, setSaved] = useState({
    title: content?.title ?? '', body: content?.body ?? '', parentId: hierarchy?.parentId ?? '', readerChoice,
    poll: pollKey(draftOfPoll(poll?.current ?? null)),
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [preview, setPreview] = useState(false);
  const [version, setVersion] = useState(content?.version ?? null);
  // What the editor offers and shows besides the fields; loading a newer version replaces it.
  const [stored, setStored] = useState({
    images: content?.images ?? [], groups: readers?.groups ?? [], options: hierarchy?.options ?? [],
    hasSubpages: hierarchy?.hasSubpages ?? false, pollLocked: poll?.current?.locked ?? false,
  });
  const [conflict, setConflict] = useState<VersionConflict<ContentEditorState> | null>(null);
  // Own inputs replaced by a newer version; each stays until it is hidden.
  const [kept, setKept] = useState<{ id: number; fields: KeptField[] }[]>([]);
  const keptCount = useRef(0);
  const saveButton = useRef<HTMLButtonElement>(null);
  // Set while the dialog asks about unsaved changes; it goes where the user wanted to go.
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  const router = useRouter();
  const textarea = useRef<HTMLTextAreaElement>(null);
  // A "saved" message is stale as soon as the text changes again.
  const edit = (change: () => void) => { change(); setMessage((current) => (current?.kind === 'ok' ? null : current)); };
  // A textarea counts a line break as one character; stored texts may still carry CRLF.
  const bodyLength = characterCount(normalizeLineBreaks(body));
  const currentPoll = pollKey(pollDraft);
  const dirty = title !== saved.title || body !== saved.body || parentId !== saved.parentId || readerChoice !== saved.readerChoice
    || currentPoll !== saved.poll;
  // Kept input would be lost with the view, like unsaved fields.
  const unsaved = dirty || kept.length > 0;
  const input: ContentInput = { title, body, parentId, restricted, readerIds };
  const heading = contentId ? kindTexts.edit : kindTexts.create;
  const leaveTarget = cancelHref ?? (contentId ? `${collection}/${contentId}` : '/');

  useLeaveGuard(unsaved, (go) => setLeaving({ go }));
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(input, pollDraft, saved, version);
  }

  // Sends `values` as a change of `base`, the version of the server they were typed on.
  async function save(values: ContentInput, draft: PollDraft | null, base: SavedInput, baseVersion: number | null) {
    const choice = readersKey(values.restricted, values.readerIds);
    const sent: SavedInput = { title: values.title, body: values.body, parentId: values.parentId, readerChoice: choice, poll: pollKey(draft) };
    setBusy(true);
    setMessage(null);
    try {
      const form = new FormData();
      form.set('title', values.title);
      form.set('body', values.body);
      if (baseVersion !== null) form.set('version', String(baseVersion));
      // An untouched assignment is not sent, so saving text never undoes a change made elsewhere in the meantime.
      if (sent.parentId !== base.parentId) form.set('parentId', values.parentId);
      if (sent.readerChoice !== base.readerChoice) {
        form.set('readers', values.restricted ? 'groups' : 'all');
        if (values.restricted) for (const id of values.readerIds) form.append('readerGroupIds', id);
      }
      // An untouched poll is not sent either. Without a poll section nothing is said about it.
      if (poll && sent.poll !== base.poll) {
        form.set('poll', draft ? 'save' : 'remove');
        if (draft) {
          form.set('pollQuestion', draft.question);
          for (const option of draft.options) form.append('pollOptions', option);
          form.set('pollMultiple', draft.multiple ? 'on' : 'off');
          form.set('pollEndsAt', draft.endsAt);
        }
      }
      const response = await fetch(contentId ? `${collection}/${contentId}/update` : createAt, { method: 'POST', body: form });
      const data = await response.json() as { id?: string; error?: string; reason?: string } & Partial<VersionConflict<ContentEditorState>>;
      if (response.ok && data.id) {
        setContentId(data.id);
        if (!contentId) showSavedAddress(data.id);
        setVersion(data.version ?? null);
        setSaved(sent);
        setPollEnded(isPollEnded(parseBerlinLocalTime(draft?.endsAt), new Date()));
        if (sent.parentId !== '') setInNavigation(false);
        setMessage({ kind: 'ok', text: kindTexts.saved });
      } else if (data.reason === versionConflictReason && data.current) {
        const newer = data as VersionConflict<ContentEditorState>;
        const theirDraft = draftOfPoll(newer.current.poll ?? null);
        const samePoll = sent.poll === base.poll || sent.poll === pollKey(theirDraft);
        if (samePoll && sameAsTyped(values, base, newer.current)) {
          takeOver(newer);
          setPollDraft(theirDraft);
          setSettings(rebase(values, base, newer.current));
          // Title and text as they stand in the fields, which may differ from the stored ones in space only.
          setSaved({ ...savedOf(inputOf(newer.current), pollKey(theirDraft)), title: sent.title, body: sent.body });
          setMessage({ kind: 'ok', text: kindTexts.saved });
        } else {
          setConflict(newer);
          setMessage({ kind: 'error', text: data.error ?? kindTexts.saveFailed });
        }
      } else {
        setMessage({ kind: 'error', text: data.error ?? kindTexts.saveFailed });
      }
    } catch {
      setMessage({ kind: 'error', text: commonTexts.unreachable });
    }
    setBusy(false);
  }

  function takeOver({ version: newer, current }: VersionConflict<ContentEditorState>) {
    setVersion(newer);
    setStored({
      images: current.images, groups: current.readers.groups, options: current.hierarchy?.options ?? [],
      hasSubpages: current.hierarchy?.hasSubpages ?? false, pollLocked: current.poll?.locked ?? false,
    });
    setPollEnded(current.poll?.ended ?? false);
    setInNavigation(current.hierarchy?.inNavigation ?? false);
  }

  function setSettings(values: ContentInput) {
    setParentId(values.parentId);
    setRestricted(values.restricted);
    setReaderIds(values.readerIds);
  }

  // An untouched poll follows the newer version, like the other settings.
  const pollOver = (theirs: ContentEditorState) => (currentPoll !== saved.poll ? pollDraft : draftOfPoll(theirs.poll ?? null));

  function pollSummary(draft: PollDraft | null) {
    if (!draft) return texts.editor.poll.none;
    return [
      draft.question,
      ...draft.options.filter(Boolean).map((option) => `- ${option}`),
      ...draft.multiple ? [texts.editor.poll.multiple] : [],
      ...draft.endsAt ? [`${texts.editor.poll.endsAt}: ${draft.endsAt.replace('T', ' ')}`] : [],
    ].join('\n');
  }

  // Title, text and the settings that differ from the newer version, as they would be saved over it.
  function comparedFields(theirs: ContentEditorState): ComparedField[] {
    const newer = inputOf(theirs);
    const next = rebase(input, saved, theirs);
    const parentName = (id: string) => theirs.hierarchy?.options.find((option) => option.id === id)?.title ?? texts.editor.parentNone;
    const audienceName = (values: ContentInput) => values.restricted
      ? theirs.readers.groups.filter((group) => values.readerIds.includes(group.id)).map((group) => group.name).join(', ')
        || texts.editor.noGroup
      : kindTexts.audience.everyone;
    const settings = [
      { label: texts.editor.parent, theirs: parentName(newer.parentId), mine: parentName(next.parentId) },
      { label: kindTexts.audience.legend, theirs: audienceName(newer), mine: audienceName(next) },
      ...poll ? [{ label: texts.editor.poll.legend, theirs: pollSummary(draftOfPoll(theirs.poll ?? null)), mine: pollSummary(pollOver(theirs)) }] : [],
    ].filter((field) => field.theirs !== field.mine);
    return [
      { label: texts.editor.titleLabel, theirs: newer.title, mine: title },
      ...settings,
      { label: texts.editor.body, theirs: newer.body, mine: body },
    ];
  }

  function loadNewer(newer: VersionConflict<ContentEditorState>) {
    const theirs = inputOf(newer.current);
    const fields = comparedFields(newer.current).map(({ label, mine }) => ({ label, value: mine }));
    keptCount.current += 1;
    setKept((current) => [...current, { id: keptCount.current, fields }]);
    const theirDraft = draftOfPoll(newer.current.poll ?? null);
    takeOver(newer);
    setTitle(theirs.title);
    setBody(theirs.body);
    setSettings(theirs);
    setPollDraft(theirDraft);
    setSaved(savedOf(theirs, pollKey(theirDraft)));
    setMessage(null);
    setConflict(null);
  }

  // The save button was disabled when the dialog opened, so the dialog cannot give the focus back by itself.
  const focusSaveButton = () => requestAnimationFrame(() => saveButton.current?.focus());

  // Saves on top of the version the dialog showed; a third save in between is asked about again.
  async function overwrite(newer: VersionConflict<ContentEditorState>) {
    const next = rebase(input, saved, newer.current);
    const draft = pollOver(newer.current);
    const baseline = savedOf(inputOf(newer.current), pollKey(draftOfPoll(newer.current.poll ?? null)));
    takeOver(newer);
    setSettings(next);
    setPollDraft(draft);
    setSaved(baseline);
    setConflict(null);
    await save(next, draft, baseline, newer.version);
    focusSaveButton();
  }

  // Ends the saved poll at once; the end shown moves to now, as the server stored it.
  async function closePoll() {
    if (!contentId || !pollDraft) return;
    setClosingPoll(true);
    setPollFailure(null);
    try {
      const response = await fetch(`${collection}/${contentId}/poll/close`, { method: 'POST' });
      const data = await response.json().catch(() => ({})) as { error?: string; endsAt?: string; version?: number };
      if (response.ok && data.endsAt) {
        const next = { ...pollDraft, endsAt: data.endsAt };
        setPollDraft(next);
        setSaved((current) => ({ ...current, poll: pollKey(next) }));
        setPollEnded(true);
        // Only the step right after the own version is taken over: anything saved in between is still asked about.
        setVersion((current) => (current !== null && data.version === current + 1 ? data.version : current));
      } else {
        setPollFailure(data.error ?? texts.editor.poll.closeFailed);
      }
    } catch {
      setPollFailure(commonTexts.unreachable);
    }
    setClosingPoll(false);
  }

  // A reload or bookmark now leads to the saved entry, in the admin area as outside it. Replacing the address
  // keeps the editor as it is; navigating would load it anew and drop what was typed in the meantime.
  function showSavedAddress(id: string) {
    window.history.replaceState(null, '', window.location.pathname.replace(/new$/, `${id}/edit`));
    document.title = document.title.replace(documentTitles.newTitle, documentTitles.editTitle);
  }

  const changeText = (text: string) => edit(() => setBody(text));

  const images = usePageImages({ textarea, pageId: contentId ?? null, onText: changeText });

  function format(formatKind: FormatKind) {
    const field = textarea.current;
    if (!field) return;
    const result = applyFormat(body, field.selectionStart, field.selectionEnd, formatKind);
    changeText(result.text);
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(result.selectionStart, result.selectionEnd);
    });
  }

  function cancel() {
    const go = () => router.push(leaveTarget);
    if (unsaved) setLeaving({ go });
    else go();
  }

  return (
    <section className="content-editor" aria-labelledby="editor-title">
      <ViewHeader crumbs={crumbs && [...crumbs, { label: heading }]} title={heading} titleId="editor-title" />
      {kept.map((entry) => (
        <KeptInput key={entry.id} fields={entry.fields} onHide={() => {
          setKept((current) => current.filter((other) => other.id !== entry.id));
          document.getElementById('content-title')?.focus();
        }} />
      ))}
      <form onSubmit={submit}>
        <FormField id="content-title" name="title" label={texts.editor.titleLabel} type="text" value={title} onChange={(event) => edit(() => setTitle(event.target.value))}
          maxLength={maximumTitleLength} required />
        {hierarchy && (stored.hasSubpages ? (
          <p className="form-help editor-locked">{texts.editor.hasSubpages}</p>
        ) : (
          <Select id="content-parent" name="parentId" label={texts.editor.parent} value={parentId}
            options={[{ value: '', label: texts.editor.parentNone }, ...stored.options.map((option) => ({ value: option.id, label: option.title }))]}
            onChange={(value) => edit(() => setParentId(value))}
            help={`${texts.editor.parentHelp}${inNavigation && parentId !== '' ? texts.editor.parentHelpRemoved : ''}`} />
        ))}
        {readers && (
          <GroupAudienceField texts={kindTexts.audience} groups={stored.groups} restricted={restricted} selected={readerIds}
            onChange={(nextRestricted, nextIds) => edit(() => { setRestricted(nextRestricted); setReaderIds(nextIds); })} />
        )}
        <div className="editor-modes">
          <Segmented label={texts.editor.view} options={editorModes} value={preview ? 'preview' : 'write'}
            onChange={(mode) => setPreview(mode === 'preview')} />
        </div>
        {/* The field stays mounted while hidden, so the text is submitted from either view. */}
        <div hidden={preview}>
          <div className="editor-toolbar" role="toolbar" aria-label={texts.editor.formatting}>
            {formatKinds.map((formatKind) => (
              <Button key={formatKind} type="button" size="sm" onClick={() => format(formatKind)}>{texts.editor.format[formatKind]}</Button>
            ))}
            {kind === 'page' && images.button}
          </div>
          {images.failure && <Notice kind="error">{images.failure}</Notice>}
          <div className="form-field">
            <label htmlFor="content-body">{texts.editor.body}</label>
            <textarea ref={textarea} className="form-input" id="content-body" name="body" rows={16} value={body}
              onChange={(event) => edit(() => setBody(event.target.value))} maxLength={maximumBodyLength} aria-describedby="content-body-count"
              {...(kind === 'page' ? images.field : {})} />
            <p id="content-body-count" className="editor-count">
              {texts.editor.count(bodyLength.toLocaleString(localeOf(language)), maximumBodyLength.toLocaleString(localeOf(language)))}
            </p>
          </div>
          <details className="editor-help">
            <summary>{texts.editor.help}</summary>
            <table className="data-table">
              <thead>
                <tr><th scope="col">{texts.editor.youWrite}</th><th scope="col">{texts.editor.youGet}</th></tr>
              </thead>
              <tbody>
                {formatExamples.map(({ input, result }) => (
                  <tr key={input}><td><code>{input}</code></td><td>{result}</td></tr>
                ))}
              </tbody>
            </table>
            <p>{texts.editor.paragraph}</p>
          </details>
        </div>
        {preview && (
          <div className="editor-preview" aria-label={texts.editor.preview} role="region">
            <h3>{title || texts.editor.untitled}</h3>
            {body.trim() ? <Markdown source={body} images={[...stored.images, ...images.added]} /> : <p>{texts.editor.noBody}</p>}
          </div>
        )}
        {poll && (
          <PollEditor draft={pollDraft} onChange={(next) => edit(() => setPollDraft(next))} locked={stored.pollLocked}
            ended={pollEnded} canClose={Boolean(contentId) && currentPoll === saved.poll} closing={closingPoll} onClose={() => void closePoll()}
            failure={pollFailure} />
        )}
        <div className="editor-status">
          {images.pending && <Notice kind="info">{texts.editor.image.uploading}</Notice>}
          {dirty && !message && !images.pending && <Notice kind="info">{texts.editor.unsaved}</Notice>}
          {message && <Notice kind={message.kind === 'error' ? 'error' : 'success'}>{message.text}</Notice>}
        </div>
        <div className="editor-actions">
          <Button type="button" variant="ghost" onClick={cancel}>{texts.editor.cancel}</Button>
          <Button ref={saveButton} type="submit" variant="primary" disabled={busy || images.pending}>{texts.editor.save}</Button>
        </div>
      </form>
      {images.dialog}
      {conflict && (
        <VersionConflictDialog changedBy={conflict.changedBy} changedAt={conflict.changedAt} comparison={comparedFields(conflict.current)}
          onLoad={() => loadNewer(conflict)} onOverwrite={() => void overwrite(conflict)}
          onClose={() => { setConflict(null); focusSaveButton(); }} />
      )}
      <Dialog open={leaving !== null} title={texts.editor.discardTitle} size="sm" onClose={() => setLeaving(null)}>
        <p>{texts.editor.discardBody}</p>
        <div className="dialog-actions">
          <Button type="button" onClick={() => setLeaving(null)}>{texts.editor.keepEditing}</Button>
          <Button type="button" variant="danger" onClick={() => { setLeaving(null); setSaved({ title, body, parentId, readerChoice, poll: currentPoll }); setKept([]); leaving?.go(); }}>{texts.editor.discard}</Button>
        </div>
      </Dialog>
    </section>
  );
}
