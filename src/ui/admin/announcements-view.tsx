'use client';

import { useFeatures } from '@/ui/features';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, ButtonLink } from '@/ui/components/button';
import { RowMenu } from '@/ui/components/row-menu';
import { AnnouncementsIcon, EditIcon, TrashIcon } from '@/ui/icons';
import { AdminHeader } from './admin-header';
import { DeleteAnnouncementDialog, type DialogAnnouncement } from './announcement-dialogs';
import type { FormFailureCode } from '@/domain/form-failure';
import { FormFailureNotice } from '@/ui/components/form-failure-notice';
import { Notice } from '@/ui/components/notice';
import { EmptyState } from '@/ui/components/empty-state';
import { AppLink } from '@/ui/components/app-link';
import { AnnouncementAudience } from '@/ui/announcements/announcement-audience';
import type { GroupColor } from '@/domain/group-colors';

type AnnouncementRow = DialogAnnouncement & {
  authorName: string; updatedAt: string; withdrawn: boolean; audience: { id: string; name: string; color: GroupColor }[];
};

export function AnnouncementsView({ announcements, changeStatus, failure }: {
  announcements: readonly AnnouncementRow[] | null;
  changeStatus?: 'saved';
  failure?: FormFailureCode;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState<DialogAnnouncement | null>(null);
  // Switched off, the view only shows: the server refuses every change.
  const locked = !useFeatures().has('announcements');

  return (
    <>
      <AdminHeader view="announcements" count={announcements?.length}
        action={locked
          ? <Button variant="primary" type="button" disabled>Neue Ankündigung</Button>
          : <ButtonLink variant="primary" href="/admin/announcements/new">Neue Ankündigung</ButtonLink>} />
      {changeStatus === 'saved' && <Notice kind="success">Die Änderung wurde gespeichert.</Notice>}
      <FormFailureNotice code={failure} />
      {announcements === null ? (
        <Notice kind="error">Die Ankündigungen konnten nicht geladen werden. Lade die Seite erneut.</Notice>
      ) : (
        <>
          <AnnouncementTable locked={locked} id="admin-announcements-active" title="Aktive Ankündigungen" empty="Es gibt keine aktive Ankündigung."
            rows={announcements.filter((item) => !item.withdrawn)} onDelete={setDeleting} />
          <AnnouncementTable locked={locked} id="admin-announcements-withdrawn" title="Zurückgenommen" empty="Es gibt keine zurückgenommene Ankündigung."
            rows={announcements.filter((item) => item.withdrawn)} onDelete={setDeleting} />
        </>
      )}
      <DeleteAnnouncementDialog announcement={deleting} onClose={() => setDeleting(null)} onChanged={() => router.refresh()} />
    </>
  );
}

function AnnouncementTable({ id, title, empty, rows, locked, onDelete }: {
  locked: boolean;
  id: string; title: string; empty: string; rows: readonly AnnouncementRow[]; onDelete: (item: DialogAnnouncement) => void;
}) {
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
                <th scope="col">Titel</th><th scope="col">Sichtbar für</th><th scope="col">Autor</th><th scope="col">Zuletzt geändert</th>
                <th scope="col" className="data-actions">Aktionen</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.id}>
                  <th scope="row"><AppLink href={`/announcements/${item.id}`}>{item.title}</AppLink></th>
                  <td data-label="Sichtbar für"><AnnouncementAudience audience={item.audience} /></td>
                  <td data-label="Autor">{item.authorName}</td>
                  <td data-label="Zuletzt geändert">{item.updatedAt}</td>
                  <td className="data-actions">
                    {!locked && <RowMenu name={item.title}>
                      <li>
                        <AppLink href={`/admin/announcements/${item.id}/edit`} aria-label={`Bearbeiten: ${item.title}`}><EditIcon />Bearbeiten</AppLink>
                      </li>
                      <li>
                        <form action={`/admin/api/announcements/${item.id}`} method="post">
                          <input type="hidden" name="intent" value={item.withdrawn ? 'restore' : 'withdraw'} />
                          <button type="submit" aria-label={`${item.withdrawn ? 'Erneut veröffentlichen' : 'Zurücknehmen'}: ${item.title}`}>
                            <AnnouncementsIcon />{item.withdrawn ? 'Erneut veröffentlichen' : 'Zurücknehmen'}
                          </button>
                        </form>
                      </li>
                      <li>
                        <button type="button" className="menu-danger" aria-label={`Löschen: ${item.title}`} onClick={() => onDelete(item)}>
                          <TrashIcon />Löschen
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
    </section>
  );
}
