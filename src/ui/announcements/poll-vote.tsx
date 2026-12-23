'use client';

import { useState, type FormEvent } from 'react';
import type { PollView } from '@/domain/polls';
import { Button } from '@/ui/components/button';
import { Notice } from '@/ui/components/notice';
import { postForm } from '@/ui/components/post-form';
import { ResultBars } from '@/ui/components/result-bars';
import { useTexts } from '@/ui/i18n/language-provider';
import { useLiveData } from '@/ui/realtime/use-live-data';
import { useRealtimeEvent } from '@/ui/realtime/connection';

// The poll below an announcement: the ballot while it is open (a vote can be changed until the end) and the result as bars
// once the viewer has voted or the poll has ended. `initial` is the state at the time of rendering the page, then the
// live data takes over: every signal of a changed poll loads it again.
export function PollVote({ announcementId, initial, endsLabel }: { announcementId: string; initial: PollView; endsLabel: string | null }) {
  const texts = useTexts().content.announcements.poll;
  const { data, failed, reload } = useLiveData<{ poll: PollView }>(`/announcements/${announcementId}/poll`);
  useRealtimeEvent(['polls:changed', 'features:changed'], () => void reload());
  // Our own answer is newer than the data it was sent after, until the next load replaces that data.
  const [own, setOwn] = useState<{ base: unknown; poll: PollView } | null>(null);
  const [choice, setChoice] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const poll = own && own.base === data ? own.poll : data?.poll ?? initial;
  const voted = poll.options.filter((option) => option.own).map((option) => option.id);
  const selected = choice ?? voted;
  const toggle = (id: string, checked: boolean) => setChoice(poll.multiple
    ? (checked ? [...selected, id] : selected.filter((other) => other !== id))
    : [id]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData();
    for (const id of selected) form.append('option', id);
    setBusy(true);
    setMessage(null);
    const { ok, data: answer } = await postForm(`/announcements/${announcementId}/poll/vote`, form);
    setBusy(false);
    if (ok) {
      setOwn({ base: data, poll: (answer as { poll: PollView }).poll });
      setChoice(null);
      setMessage({ kind: 'success', text: texts.saved });
    } else {
      // The choice stays, so nothing has to be selected again.
      setMessage({ kind: 'error', text: answer.error ?? texts.voteFailed });
      if (answer.reason === 'poll-ended') void reload();
    }
  }

  const result = poll.voters !== null && poll.options.every((option) => option.votes !== null)
    ? <ResultBars rows={poll.options.map((option) => ({ id: option.id, label: option.label, votes: option.votes!, own: option.own }))} voters={poll.voters} />
    : null;

  return (
    <section className="poll" id="poll" aria-labelledby="poll-title">
      <h2 id="poll-title" className="poll-title">{poll.question}</h2>
      <p className="form-help">
        {poll.ended ? texts.ended : poll.multiple ? texts.multiple : texts.single}
        {!poll.ended && endsLabel && ` ${texts.endsAt(endsLabel)}`}
      </p>
      {failed && <Notice kind="error">{texts.loadFailed}</Notice>}
      {!poll.ended && (
        <form className="poll-ballot" onSubmit={submit}>
          <fieldset className="poll-choices" disabled={busy}>
            <legend className="visually-hidden">{poll.question}</legend>
            {poll.options.map((option) => (
              <label key={option.id} className="poll-choice">
                <input type={poll.multiple ? 'checkbox' : 'radio'} name="option" value={option.id}
                  checked={selected.includes(option.id)} onChange={(event) => toggle(option.id, event.target.checked)} />
                {option.label}
              </label>
            ))}
          </fieldset>
          <div className="poll-actions">
            <Button type="submit" variant="primary" disabled={busy || selected.length === 0}>
              {busy ? texts.saving : voted.length > 0 ? texts.change : texts.vote}
            </Button>
          </div>
        </form>
      )}
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      {result ?? (!poll.ended && <p className="form-help">{texts.hidden}</p>)}
      {poll.voters !== null && (
        <p className="form-help">{poll.voters === 0 ? texts.voters.none : poll.voters === 1 ? texts.voters.one : texts.voters.other(poll.voters)}</p>
      )}
    </section>
  );
}
