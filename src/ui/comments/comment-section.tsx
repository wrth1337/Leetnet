'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { maximumCommentLength } from '@/domain/comments';
import { splitCommentCode } from '@/domain/comment-code';
import { splitLinks } from '@/domain/links';
import { characterCount, cleanText } from '@/domain/text';
import { formatRelativeTime } from '@/domain/time-format';
import { CodeBlock, InlineCode } from '@/ui/components/copyable-code';
import { Actions, useAction } from '@/ui/components/dialog-action';
import { postForm } from '@/ui/components/post-form';
import { Dialog } from '@/ui/components/dialog';
import { Button, IconButton } from '@/ui/components/button';
import { TrashIcon } from '@/ui/icons';
import { Notice } from '@/ui/components/notice';
import { Avatar } from '@/ui/components/avatar';
import { EmptyState } from '@/ui/components/empty-state';
import { PersonLink } from '@/ui/components/person-link';
import { useServerClock } from '@/ui/components/use-server-clock';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

export type CommentView = {
  authorId: string;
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
  const language = useLanguage();
  const texts = useTexts().content.comments;
  const router = useRouter();
  const [deleting, setDeleting] = useState<CommentView | null>(null);
  const current = useServerClock(now);
  const url = `/announcements/${announcementId}/comments`;

  return (
    <section className="comments" aria-labelledby="comments-title">
      <h2 id="comments-title">{texts.title}{comments && ` (${comments.length})`}</h2>
      {comments === null ? (
        <Notice kind="error">{texts.loadFailed}</Notice>
      ) : comments.length === 0 ? (
        <EmptyState compact>{texts.empty}</EmptyState>
      ) : (
        <ol className="comment-list">
          {comments.map((comment) => (
            <li key={comment.id} className="comment">
              <PersonLink id={comment.authorId} avatarOnly>
                <Avatar id={comment.authorId} size="sm">{comment.initials}</Avatar>
              </PersonLink>
              <div className="comment-main">
                <p className="comment-meta">
                  <strong><PersonLink id={comment.authorId}>{comment.authorName}</PersonLink></strong>
                  <time dateTime={comment.createdAt} title={comment.exactTime}>
                    {formatRelativeTime(language, Date.parse(comment.createdAt), current) ?? comment.day}
                  </time>
                </p>
                <div className="comment-body"><CommentBody body={comment.body} /></div>
              </div>
              {comment.canDelete && (
                <IconButton label={texts.deleteLabel(comment.authorName)} variant="danger" onClick={() => setDeleting(comment)}>
                  <TrashIcon />
                </IconButton>
              )}
            </li>
          ))}
        </ol>
      )}
      {open
        ? <CommentForm url={url} onSaved={() => router.refresh()} />
        : <p className="form-help">{texts.closed}</p>}
      <Dialog open={deleting !== null} title={texts.deleteTitle} size="sm" onClose={() => setDeleting(null)}>
        {deleting && (
          <DeleteBody url={`${url}/${deleting.id}/delete`} authorName={deleting.authorName}
            onClose={() => setDeleting(null)} onChanged={() => router.refresh()} />
        )}
      </Dialog>
    </section>
  );
}

function CommentBody({ body }: { body: string }) {
  return splitCommentCode(body).map((part, index) => {
    if (part.type === 'code') return <InlineCode key={index} text={part.text} />;
    if (part.type === 'codeBlock') return <CodeBlock key={index} text={part.text} />;
    return splitLinks(part.text).map((segment, position) => (segment.href
      ? <a key={`${index}-${position}`} href={segment.href} rel="noopener noreferrer">{segment.text}</a>
      : segment.text));
  });
}

function CommentForm({ url, onSaved }: { url: string; onSaved: () => void }) {
  const texts = useTexts().content.comments;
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
      setMessage({ kind: 'ok', text: texts.published });
      onSaved();
    } else {
      // The text stays in the field, so nothing has to be typed again.
      setMessage({ kind: 'error', text: data.error ?? texts.saveFailed });
    }
    setBusy(false);
  }

  return (
    <form className="comment-form" method="post" action={url} onSubmit={(event) => void submit(event)}>
      <label htmlFor="comment-body" className="form-label">{texts.yours}</label>
      <textarea className="form-input" id="comment-body" name="body" rows={3} required value={text} readOnly={busy}
        aria-describedby="comment-count"
        onChange={(event) => { setText(event.target.value); setMessage(null); }} />
      <p id="comment-count" className="editor-count">{texts.count(String(length), String(maximumCommentLength))}</p>
      {message && <Notice kind={message.kind === 'ok' ? 'success' : 'error'}>{message.text}</Notice>}
      <div className="comment-actions">
        <Button variant="primary" type="submit" disabled={busy}>{busy ? texts.sending : texts.submit}</Button>
      </div>
    </form>
  );
}

function DeleteBody({ url, authorName, onClose, onChanged }: {
  url: string; authorName: string; onClose: () => void; onChanged: () => void;
}) {
  const texts = useTexts().content.comments;
  const { state, run } = useAction<unknown>(url, onChanged);
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">{texts.deleted}</Notice>
        <Actions><Button type="button" onClick={onClose}>{texts.close}</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>{texts.deleteQuestion(authorName)}</p>
      {state.kind === 'error' && <Notice kind="error" id="delete-comment-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{texts.cancel}</Button>
        <Button variant="danger" type="button" disabled={state.kind === 'saving'} onClick={() => void run(new FormData())}>{texts.deleteConfirm}</Button>
      </Actions>
    </>
  );
}
