'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { applyFormat, type FormatKind } from '@/domain/markdown-format';
import { characterCount, normalizeLineBreaks } from '@/domain/text';
import { maximumBodyLength, maximumTitleLength, type ContentKind } from '@/domain/content-input';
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

// One comparable value for the choice, whatever order the groups were ticked in.
const readersKey = (restricted: boolean, selected: readonly string[]) => (restricted ? `groups:${[...selected].sort().join()}` : 'all');

export function ContentEditor({ content, kind, crumbs, cancelHref, hierarchy, readers, poll }: {
  content?: { id: string; title: string; body: string; images?: PageImageInfo[] };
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
  const heading = contentId ? kindTexts.edit : kindTexts.create;
  const leaveTarget = cancelHref ?? (contentId ? `${collection}/${contentId}` : '/');

  useLeaveGuard(dirty, (go) => setLeaving({ go }));
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const sent = { title, body, parentId, readerChoice, poll: currentPoll };
    setBusy(true);
    setMessage(null);
    try {
      const form = new FormData(event.currentTarget);
      // An untouched assignment is not sent, so saving text never undoes a change made elsewhere in the meantime.
      if (sent.parentId === saved.parentId) form.delete('parentId');
      if (sent.readerChoice === saved.readerChoice) {
        form.delete('readers');
        form.delete('readerGroupIds');
      }
      // An untouched poll is not sent either. Without a poll section nothing is said about it.
      if (poll && sent.poll !== saved.poll) {
        form.set('poll', pollDraft ? 'save' : 'remove');
        if (pollDraft) {
          form.set('pollQuestion', pollDraft.question);
          for (const option of pollDraft.options) form.append('pollOptions', option);
          form.set('pollMultiple', pollDraft.multiple ? 'on' : 'off');
          form.set('pollEndsAt', pollDraft.endsAt);
        }
      }
      const response = await fetch(contentId ? `${collection}/${contentId}/update` : createAt, { method: 'POST', body: form });
      const data = await response.json() as { id?: string; error?: string };
      if (response.ok && data.id) {
        setContentId(data.id);
        if (!contentId) showSavedAddress(data.id);
        setSaved(sent);
        setPollEnded(isPollEnded(parseBerlinLocalTime(pollDraft?.endsAt), new Date()));
        if (sent.parentId !== '') setInNavigation(false);
        setMessage({ kind: 'ok', text: kindTexts.saved });
      } else {
        setMessage({ kind: 'error', text: data.error ?? kindTexts.saveFailed });
      }
    } catch {
      setMessage({ kind: 'error', text: commonTexts.unreachable });
    }
    setBusy(false);
  }

  // Ends the saved poll at once; the end shown moves to now, as the server stored it.
  async function closePoll() {
    if (!contentId || !pollDraft) return;
    setClosingPoll(true);
    setPollFailure(null);
    try {
      const response = await fetch(`${collection}/${contentId}/poll/close`, { method: 'POST' });
      const data = await response.json().catch(() => ({})) as { error?: string; endsAt?: string };
      if (response.ok && data.endsAt) {
        const next = { ...pollDraft, endsAt: data.endsAt };
        setPollDraft(next);
        setSaved((current) => ({ ...current, poll: pollKey(next) }));
        setPollEnded(true);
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
    if (dirty) setLeaving({ go });
    else go();
  }

  return (
    <section className="content-editor" aria-labelledby="editor-title">
      <ViewHeader crumbs={crumbs && [...crumbs, { label: heading }]} title={heading} titleId="editor-title" />
      <form onSubmit={save}>
        <FormField id="content-title" name="title" label={texts.editor.titleLabel} type="text" value={title} onChange={(event) => edit(() => setTitle(event.target.value))}
          maxLength={maximumTitleLength} required />
        {hierarchy && (hierarchy.hasSubpages ? (
          <p className="form-help editor-locked">{texts.editor.hasSubpages}</p>
        ) : (
          <Select id="content-parent" name="parentId" label={texts.editor.parent} value={parentId}
            options={[{ value: '', label: texts.editor.parentNone }, ...hierarchy.options.map((option) => ({ value: option.id, label: option.title }))]}
            onChange={(value) => edit(() => setParentId(value))}
            help={`${texts.editor.parentHelp}${inNavigation && parentId !== '' ? texts.editor.parentHelpRemoved : ''}`} />
        ))}
        {readers && (
          <GroupAudienceField texts={kindTexts.audience} groups={readers.groups} restricted={restricted} selected={readerIds}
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
            {body.trim() ? <Markdown source={body} images={[...content?.images ?? [], ...images.added]} /> : <p>{texts.editor.noBody}</p>}
          </div>
        )}
        {poll && (
          <PollEditor draft={pollDraft} onChange={(next) => edit(() => setPollDraft(next))} locked={poll.current?.locked ?? false}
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
          <Button type="submit" variant="primary" disabled={busy || images.pending}>{texts.editor.save}</Button>
        </div>
      </form>
      {images.dialog}
      <Dialog open={leaving !== null} title={texts.editor.discardTitle} size="sm" onClose={() => setLeaving(null)}>
        <p>{texts.editor.discardBody}</p>
        <div className="dialog-actions">
          <Button type="button" onClick={() => setLeaving(null)}>{texts.editor.keepEditing}</Button>
          <Button type="button" variant="danger" onClick={() => { setLeaving(null); setSaved({ title, body, parentId, readerChoice, poll: currentPoll }); leaving?.go(); }}>{texts.editor.discard}</Button>
        </div>
      </Dialog>
    </section>
  );
}
