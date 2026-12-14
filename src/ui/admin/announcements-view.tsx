'use client';

import { lazyDialog } from '@/ui/components/lazy-dialog';
import { useFeatures } from '@/ui/features';
import { useRouter } from 'next/navigation';
import { useTexts } from '@/ui/i18n/language-provider';
import { useState } from 'react';
import { Button, ButtonLink } from '@/ui/components/button';
import { RowMenu } from '@/ui/components/row-menu';
import { AnnouncementsIcon, EditIcon, TrashIcon } from '@/ui/icons';
import { AdminHeader } from './admin-header';
import type { DialogAnnouncement } from './announcement-dialogs';
import type { FormFailureCode } from '@/domain/form-failure';
import { FormFailureNotice } from '@/ui/components/form-failure-notice';
import { Notice } from '@/ui/components/notice';
import { EmptyState } from '@/ui/components/empty-state';
import { AppLink } from '@/ui/components/app-link';
import { AnnouncementAudience } from '@/ui/announcements/announcement-audience';
import type { GroupColor } from '@/domain/group-colors';

const DeleteAnnouncementDialog = lazyDialog(() => import('./announcement-dialogs').then((m) => m.DeleteAnnouncementDialog), (props) => props.announcement !== null);

type AnnouncementRow = DialogAnnouncement & {
  authorName: string; updatedAt: string; withdrawn: boolean; audience: { id: string; name: string; color: GroupColor }[];
};

// A page of one status; `next` is the mark of the following one, null at the end.
type Page = { rows: readonly AnnouncementRow[]; next: string | null };

export function AnnouncementsView({ announcements, changeStatus, failure }: {
  announcements: { active: Page; withdrawn: Page; counts: { active: number; withdrawn: number } } | null;
  changeStatus?: 'saved';
  failure?: FormFailureCode;
}) {
  const texts = useTexts().adminContent.announcements;
  const router = useRouter();
  const [deleting, setDeleting] = useState<DialogAnnouncement | null>(null);
  // Switched off, the view only shows: the server refuses every change.
  const locked = !useFeatures().has('announcements');

  return (
    <>
      <AdminHeader view="announcements" count={announcements ? announcements.counts.active + announcements.counts.withdrawn : undefined}
        action={locked
          ? <Button variant="primary" type="button" disabled>{texts.create}</Button>
          : <ButtonLink variant="primary" href="/admin/announcements/new">{texts.create}</ButtonLink>} />
      {changeStatus === 'saved' && <Notice kind="success">{texts.saved}</Notice>}
      <FormFailureNotice code={failure} />
      {announcements === null ? (
        <Notice kind="error">{texts.loadFailed}</Notice>
      ) : (
        <>
          <AnnouncementTable locked={locked} id="admin-announcements-active" title={texts.active} empty={texts.activeEmpty}
            status="active" first={announcements.active} total={announcements.counts.active} onDelete={setDeleting} />
          <AnnouncementTable locked={locked} id="admin-announcements-withdrawn" title={texts.withdrawn} empty={texts.withdrawnEmpty}
            status="withdrawn" first={announcements.withdrawn} total={announcements.counts.withdrawn} onDelete={setDeleting} />
        </>
      )}
      <DeleteAnnouncementDialog announcement={deleting} onClose={() => setDeleting(null)} onChanged={() => router.refresh()} />
    </>
  );
}

function AnnouncementTable({ id, title, empty, status, first, total, locked, onDelete }: {
  locked: boolean;
  id: string; title: string; empty: string; status: 'active' | 'withdrawn'; first: Page; total: number;
  onDelete: (item: DialogAnnouncement) => void;
}) {
  const everyone = useTexts().content.announcements.everyone;
  const texts = useTexts().adminContent.announcements;
  // The page shows the first rows; the following ones are loaded here and added. A changed first page (after a
  // refresh) starts over.
  const [loaded, setLoaded] = useState<{ source: Page; rows: AnnouncementRow[]; next: string | null }>({ source: first, rows: [], next: first.next });
  if (loaded.source !== first) setLoaded({ source: first, rows: [], next: first.next });
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const rows = [...first.rows, ...loaded.rows.filter((row) => !first.rows.some((known) => known.id === row.id))];

  async function showMore() {
    if (!loaded.next) return;
    setState('loading');
    try {
      const response = await fetch(`/admin/api/announcements?${new URLSearchParams({ status, after: loaded.next })}`, { headers: { Accept: 'application/json' } });
      if (!response.ok) {
        await response.arrayBuffer().catch(() => null);
        throw new Error(`The announcements answered ${response.status}.`);
      }
      const page = await response.json() as Page;
      setLoaded((previous) => ({ ...previous, rows: [...previous.rows, ...page.rows], next: page.next }));
      setState('idle');
    } catch (error) {
      console.error('Could not load more announcements:', error);
      setState('failed');
    }
  }

  return (
    <section className="admin-section" id={id} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      {rows.length === 0 ? (
        <EmptyState compact>{empty}</EmptyState>
      ) : (
        <div className="table-scroll">
          <table className="data-table data-table-cards">
            <caption className="visually-hidden">{title}</caption>
            <thead>
              <tr>
                <th scope="col">{texts.columnTitle}</th><th scope="col">{texts.audience}</th><th scope="col">{texts.author}</th><th scope="col">{texts.changed}</th>
                <th scope="col" className="data-actions">{texts.actions}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.id}>
                  <th scope="row"><AppLink href={`/announcements/${item.id}`}>{item.title}</AppLink></th>
                  <td data-label={texts.audience}>
                    {item.audience.length === 0 ? everyone : <AnnouncementAudience audience={item.audience} />}
                  </td>
                  <td data-label={texts.author}>{item.authorName}</td>
                  <td data-label={texts.changed}>{item.updatedAt}</td>
                  <td className="data-actions">
                    {!locked && <RowMenu name={item.title}>
                      <li>
                        <AppLink href={`/admin/announcements/${item.id}/edit`} aria-label={texts.editLabel(item.title)}><EditIcon />{texts.edit}</AppLink>
                      </li>
                      <li>
                        <form action={`/admin/api/announcements/${item.id}`} method="post">
                          <input type="hidden" name="intent" value={item.withdrawn ? 'restore' : 'withdraw'} />
                          <button type="submit" aria-label={texts.withTitle(item.withdrawn ? texts.restore : texts.withdraw, item.title)}>
                            <AnnouncementsIcon />{item.withdrawn ? texts.restore : texts.withdraw}
                          </button>
                        </form>
                      </li>
                      <li>
                        <button type="button" className="menu-danger" aria-label={texts.withTitle(texts.delete, item.title)} onClick={() => onDelete(item)}>
                          <TrashIcon />{texts.delete}
                        </button>
                      </li>
                    </RowMenu>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {loaded.next && (
        <div className="table-more">
          {state === 'failed' && <Notice kind="error">{texts.loadMoreFailed}</Notice>}
          <Button type="button" disabled={state === 'loading'} onClick={() => void showMore()}>
            {texts.showMore(Math.min(first.rows.length, total - rows.length), total - rows.length)}
          </Button>
        </div>
      )}
    </section>
  );
}
