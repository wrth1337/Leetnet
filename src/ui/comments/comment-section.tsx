'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { maximumCommentLength } from '@/domain/comments';
import { splitLinks } from '@/domain/links';
import { characterCount, cleanText } from '@/domain/text';
import { formatRelativeTime } from '@/domain/time-format';
import { Actions, useAction } from '@/ui/admin/dialog-action';
import { postForm } from '@/ui/admin/post-form';
import { Dialog } from '@/ui/components/dialog';
import { Button, IconButton } from '@/ui/components/form';
import { TrashIcon } from '@/ui/icons';
import { Notice } from '@/ui/components/notice';

export type CommentView = {
  id: string;
  authorName: string;
  initials: string;
  body: string;
  createdAt: string;
  exactTime: string;
  day: string;
  canDelete: boolean;
};

// `comments` is null when they could not be loaded; `now` is the server time of this rendering.
export function CommentSection({ announcementId, comments, open, now }: {
  announcementId: string; comments: CommentView[] | null; open: boolean; now: string;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState<CommentView | null>(null);
  const current = useServerClock(now);
  const url = `/announcements/${announcementId}/comments`;

  return (
    <section className="comments" aria-labelledby="comments-title">
      <h2 id="comments-title">Kommentare{comments && ` (${comments.length})`}</h2>
      {comments === null ? (
        <Notice kind="error">Die Kommentare konnten nicht geladen werden. Lade die Seite erneut.</Notice>
      ) : comments.length === 0 ? (
        <p>Noch keine Kommentare.</p>
      ) : (
        <ol className="comment-list">
          {comments.map((comment) => (
            <li key={comment.id} className="comment">
              <span className="avatar avatar-small" aria-hidden="true">{comment.initials}</span>
              <div className="comment-main">
                <p className="comment-meta">
                  <strong>{comment.authorName}</strong>
                  <time dateTime={comment.createdAt} title={comment.exactTime}>
                    {formatRelativeTime(Date.parse(comment.createdAt), current) ?? comment.day}
                  </time>
                </p>
                <p className="comment-body">
                  {splitLinks(comment.body).map((segment, index) => (segment.href
                    ? <a key={index} href={segment.href} rel="noopener noreferrer">{segment.text}</a>
                    : segment.text))}
                </p>
              </div>
              {comment.canDelete && (
                <IconButton label={`Kommentar von ${comment.authorName} löschen`} danger onClick={() => setDeleting(comment)}>
                  <TrashIcon />
                </IconButton>
              )}
            </li>
          ))}
        </ol>
      )}
      {open
        ? <CommentForm url={url} onSaved={() => router.refresh()} />
        : <p>Diese Ankündigung ist zurückgenommen. Neue Kommentare sind nicht möglich.</p>}
      <Dialog open={deleting !== null} title="Kommentar löschen" onClose={() => setDeleting(null)}>
        {deleting && (
          <DeleteBody url={`${url}/${deleting.id}/delete`} authorName={deleting.authorName}
            onClose={() => setDeleting(null)} onChanged={() => router.refresh()} />
        )}
      </Dialog>
    </section>
  );
}

// Keeps relative times moving, based on the server's clock so a wrong clock on the device does not matter.
function useServerClock(now: string) {
  const [ticked, setTicked] = useState(() => Date.parse(now));
  useEffect(() => {
    const offset = Date.parse(now) - Date.now();
    const timer = window.setInterval(() => setTicked(Date.now() + offset), 30_000);
    return () => window.clearInterval(timer);
  }, [now]);
  return Math.max(ticked, Date.parse(now));
}

function CommentForm({ url, onSaved }: { url: string; onSaved: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const length = characterCount(cleanText(text));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setMessage(null);
    const { ok, data } = await postForm(url, form);
    if (ok) {
      setText('');
      setMessage({ kind: 'ok', text: 'Dein Kommentar wurde veröffentlicht.' });
      onSaved();
    } else {
      // The text stays in the field, so nothing has to be typed again.
      setMessage({ kind: 'error', text: data.error ?? 'Der Kommentar konnte nicht gespeichert werden.' });
    }
    setBusy(false);
  }

  return (
    <form className="comment-form" method="post" action={url} onSubmit={(event) => void submit(event)}>
      <label htmlFor="comment-body">Dein Kommentar</label>
      <textarea className="form-input" id="comment-body" name="body" rows={3} required value={text} readOnly={busy}
        aria-describedby="comment-count"
        onChange={(event) => { setText(event.target.value); setMessage(null); }} />
      <p id="comment-count" className="editor-count">{length} / {maximumCommentLength} Zeichen</p>
      {message && <Notice kind={message.kind === 'ok' ? 'success' : 'error'}>{message.text}</Notice>}
      <div className="comment-actions">
        <Button primary type="submit" disabled={busy}>{busy ? 'Wird gesendet …' : 'Kommentieren'}</Button>
      </div>
    </form>
  );
}

function DeleteBody({ url, authorName, onClose, onChanged }: {
  url: string; authorName: string; onClose: () => void; onChanged: () => void;
}) {
  const { state, run } = useAction<unknown>(url, onChanged);
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">Der Kommentar wurde gelöscht.</Notice>
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>Kommentar von {authorName} endgültig löschen? Das lässt sich nicht rückgängig machen.</p>
      {state.kind === 'error' && <Notice kind="error" id="delete-comment-error">{state.message}</Notice>}
      <Actions>
        <Button danger type="button" disabled={state.kind === 'saving'} onClick={() => void run(new FormData())}>Endgültig löschen</Button>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>Abbrechen</Button>
      </Actions>
    </>
  );
}
