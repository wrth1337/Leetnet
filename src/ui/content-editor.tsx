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
import { GroupAudienceField } from '@/ui/group-audience-field';
import type { GroupColor } from '@/domain/group-colors';

const editorModes = [{ value: 'write', label: 'Schreiben' }, { value: 'preview', label: 'Vorschau' }] as const;

type Message = { kind: 'ok' | 'error'; text: string };

const formatButtons: { kind: FormatKind; label: string }[] = [
  { kind: 'bold', label: 'Fett' },
  { kind: 'italic', label: 'Kursiv' },
  { kind: 'heading', label: 'Überschrift' },
  { kind: 'list', label: 'Liste' },
  { kind: 'link', label: 'Link' },
  { kind: 'code', label: 'Code' },
];

// Each kind has its own save entries and detail address; the editor itself is shared.
const kinds = {
  page: {
    noun: 'Die Seite', collection: '/pages', createAt: '/pages',
    newTitle: 'Seite verfassen', editTitle: 'Seite bearbeiten', newDocumentTitle: 'Neue Seite',
    audience: {
      legend: 'Lesbar für', everyone: 'Alle angemeldeten Konten', groupsLabel: 'Gruppen mit Leserecht',
      help: 'Admins und der Autor lesen die Seite immer. Eine Unterseite ist nur lesbar, wenn auch ihre übergeordnete Seite es ist. '
        + 'Wird die letzte gewählte Gruppe gelöscht, ist die Seite wieder für alle lesbar.',
    },
  },
  announcement: {
    noun: 'Die Ankündigung', collection: '/announcements', createAt: '/announcements/create',
    newTitle: 'Ankündigung verfassen', editTitle: 'Ankündigung bearbeiten', newDocumentTitle: 'Neue Ankündigung',
    audience: {
      legend: 'Sichtbar für', everyone: 'Alle', groupsLabel: 'Empfängergruppen',
      help: 'Admins und der Autor sehen die Ankündigung immer. Benachrichtigt werden nur die Empfänger. '
        + 'Wird die letzte gewählte Gruppe gelöscht, wird die Ankündigung zurückgenommen.',
    },
  },
} as const;

const formatExamples: { input: string; result: ReactNode }[] = [
  { input: '## Überschrift', result: 'Zwischenüberschrift' },
  { input: '- Eintrag', result: 'Aufzählung' },
  { input: '1. Eintrag', result: 'Nummerierte Liste' },
  { input: '**fett**', result: <strong>fett</strong> },
  { input: '*kursiv*', result: <em>kursiv</em> },
  { input: '[Text](https://…)', result: 'Link' },
  { input: '`Code`', result: <code>Code</code> },
  { input: '```', result: 'Beginnt und beendet einen Codeblock' },
];

// Only the admin editor of a page passes this; without it the assignment to a parent page stays unchanged.
type Hierarchy = { options: { id: string; title: string }[]; parentId: string | null; hasSubpages: boolean; inNavigation: boolean };

// The groups to choose from and those the page or announcement is restricted to.
type Readers = { groups: { id: string; name: string; color: GroupColor }[]; selected: string[] };

// One comparable value for the choice, whatever order the groups were ticked in.
const readersKey = (restricted: boolean, selected: readonly string[]) => (restricted ? `groups:${[...selected].sort().join()}` : 'all');

export function ContentEditor({ content, kind, crumbs, cancelHref, hierarchy, readers }: {
  content?: { id: string; title: string; body: string };
  kind: ContentKind;
  // The way to the editor in the admin area; the editor appends its own title.
  crumbs?: Crumb[];
  // Where "Abbrechen" leads; without it the editor returns to the saved page or announcement, or to the home page.
  cancelHref?: string;
  hierarchy?: Hierarchy;
  readers?: Readers;
}) {
  const { noun, collection, createAt, newTitle, editTitle, newDocumentTitle, audience } = kinds[kind];
  const [contentId, setContentId] = useState(content?.id);
  const [title, setTitle] = useState(content?.title ?? '');
  const [body, setBody] = useState(content?.body ?? '');
  const [parentId, setParentId] = useState(hierarchy?.parentId ?? '');
  // Saving a page as a subpage removes its menu entry, so the hint below must not outlive that.
  const [inNavigation, setInNavigation] = useState(hierarchy?.inNavigation ?? false);
  const [restricted, setRestricted] = useState((readers?.selected.length ?? 0) > 0);
  const [readerIds, setReaderIds] = useState(readers?.selected ?? []);
  const readerChoice = readersKey(restricted, readerIds);
  // What the server holds; any difference to the fields is an unsaved change.
  const [saved, setSaved] = useState({
    title: content?.title ?? '', body: content?.body ?? '', parentId: hierarchy?.parentId ?? '', readerChoice,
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
  const dirty = title !== saved.title || body !== saved.body || parentId !== saved.parentId || readerChoice !== saved.readerChoice;
  const heading = contentId ? editTitle : newTitle;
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
    const sent = { title, body, parentId, readerChoice };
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
      const response = await fetch(contentId ? `${collection}/${contentId}/update` : createAt, { method: 'POST', body: form });
      const data = await response.json() as { id?: string; error?: string };
      if (response.ok && data.id) {
        setContentId(data.id);
        if (!contentId) showSavedAddress(data.id);
        setSaved(sent);
        if (sent.parentId !== '') setInNavigation(false);
        setMessage({ kind: 'ok', text: `${noun} ist gespeichert.` });
      } else {
        setMessage({ kind: 'error', text: data.error ?? `${noun} konnte nicht gespeichert werden.` });
      }
    } catch {
      setMessage({ kind: 'error', text: 'Der Server ist nicht erreichbar. Versuche es erneut.' });
    }
    setBusy(false);
  }

  // A reload or bookmark now leads to the saved entry, in the admin area as outside it. Replacing the address
  // keeps the editor as it is; navigating would load it anew and drop what was typed in the meantime.
  function showSavedAddress(id: string) {
    window.history.replaceState(null, '', window.location.pathname.replace(/new$/, `${id}/edit`));
    document.title = document.title.replace(newDocumentTitle, editTitle);
  }

  const changeText = (text: string) => edit(() => setBody(text));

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
        <FormField id="content-title" name="title" label="Titel" type="text" value={title} onChange={(event) => edit(() => setTitle(event.target.value))}
          maxLength={maximumTitleLength} required />
        {hierarchy && (hierarchy.hasSubpages ? (
          <p className="form-help editor-locked">Diese Seite hat Unterseiten und kann deshalb keiner anderen Seite untergeordnet werden.</p>
        ) : (
          <Select id="content-parent" name="parentId" label="Übergeordnete Seite" value={parentId}
            options={[{ value: '', label: 'Keine (eigenständige Seite)' }, ...hierarchy.options.map((option) => ({ value: option.id, label: option.title }))]}
            onChange={(value) => edit(() => setParentId(value))}
            help={`Unterseiten erscheinen im Menü unter ihrer übergeordneten Seite.${inNavigation && parentId !== ''
              ? ' Der eigene Menüeintrag dieser Seite wird beim Speichern entfernt.' : ''}`} />
        ))}
        {readers && (
          <GroupAudienceField texts={audience} groups={readers.groups} restricted={restricted} selected={readerIds}
            onChange={(nextRestricted, nextIds) => edit(() => { setRestricted(nextRestricted); setReaderIds(nextIds); })} />
        )}
        <div className="editor-modes">
          <Segmented label="Ansicht" options={editorModes} value={preview ? 'preview' : 'write'}
            onChange={(mode) => setPreview(mode === 'preview')} />
        </div>
        {/* The field stays mounted while hidden, so the text is submitted from either view. */}
        <div hidden={preview}>
          <div className="editor-toolbar" role="toolbar" aria-label="Formatierung">
            {formatButtons.map(({ kind: formatKind, label }) => (
              <Button key={formatKind} type="button" size="sm" onClick={() => format(formatKind)}>{label}</Button>
            ))}
          </div>
          <div className="form-field">
            <label htmlFor="content-body">Text</label>
            <textarea ref={textarea} className="form-input" id="content-body" name="body" rows={16} value={body}
              onChange={(event) => edit(() => setBody(event.target.value))} maxLength={maximumBodyLength} aria-describedby="content-body-count" />
            <p id="content-body-count" className="editor-count">
              {bodyLength.toLocaleString('de-DE')} / {maximumBodyLength.toLocaleString('de-DE')} Zeichen
            </p>
          </div>
          <details className="editor-help">
            <summary>Formatierungshilfe</summary>
            <table className="data-table">
              <thead>
                <tr><th scope="col">Du schreibst</th><th scope="col">Du erhältst</th></tr>
              </thead>
              <tbody>
                {formatExamples.map(({ input, result }) => (
                  <tr key={input}><td><code>{input}</code></td><td>{result}</td></tr>
                ))}
              </tbody>
            </table>
            <p>Eine Leerzeile beginnt einen neuen Absatz.</p>
          </details>
        </div>
        {preview && (
          <div className="editor-preview" aria-label="Vorschau" role="region">
            <h3>{title || 'Ohne Titel'}</h3>
            {body.trim() ? <Markdown source={body} /> : <p>Noch kein Text.</p>}
          </div>
        )}
        <div className="editor-status">
          {dirty && !message && <Notice kind="info">Es gibt ungespeicherte Änderungen.</Notice>}
          {message && <Notice kind={message.kind === 'error' ? 'error' : 'success'}>{message.text}</Notice>}
        </div>
        <div className="editor-actions">
          <Button type="button" variant="ghost" onClick={cancel}>Abbrechen</Button>
          <Button type="submit" variant="primary" disabled={busy}>Speichern</Button>
        </div>
      </form>
      <Dialog open={leaving !== null} title="Änderungen verwerfen?" size="sm" onClose={() => setLeaving(null)}>
        <p>Es gibt ungespeicherte Änderungen. Wenn du die Seite verlässt, gehen sie verloren.</p>
        <div className="dialog-actions">
          <Button type="button" onClick={() => setLeaving(null)}>Weiter bearbeiten</Button>
          <Button type="button" variant="danger" onClick={() => { setLeaving(null); setSaved({ title, body, parentId, readerChoice }); leaving?.go(); }}>Verwerfen</Button>
        </div>
      </Dialog>
    </section>
  );
}
