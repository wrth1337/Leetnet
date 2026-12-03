'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, IconButton, IconLink } from '@/ui/components/form';
import { EditIcon, TrashIcon } from '@/ui/icons';
import { DeleteAnnouncementDialog, type DialogAnnouncement } from './announcement-dialogs';
import type { FormFailureCode } from '@/domain/form-failure';
import { FormFailureNotice } from '@/ui/components/form-failure-notice';
import { Notice } from '@/ui/components/notice';

type AnnouncementRow = DialogAnnouncement & { authorName: string; updatedAt: string; withdrawn: boolean };

export function AnnouncementsView({ announcements, changeStatus, failure }: {
  announcements: readonly AnnouncementRow[] | null;
  changeStatus?: 'saved';
  failure?: FormFailureCode;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState<DialogAnnouncement | null>(null);

  return (
    <>
      <div className="admin-toolbar">
        <span className="admin-toolbar-spacer" />
        <a className="button" href="/admin/announcements/new">Neue Ankündigung</a>
      </div>
      {changeStatus === 'saved' && <Notice kind="success">Die Änderung wurde gespeichert.</Notice>}
      <FormFailureNotice code={failure} />
      {announcements === null ? (
        <Notice kind="error">Die Ankündigungen konnten nicht geladen werden. Lade die Seite erneut.</Notice>
      ) : (
        <>
          <AnnouncementTable id="admin-announcements-active" title="Aktive Ankündigungen" empty="Es gibt keine aktive Ankündigung."
            rows={announcements.filter((item) => !item.withdrawn)} onDelete={setDeleting} />
          <AnnouncementTable id="admin-announcements-withdrawn" title="Zurückgenommen" empty="Es gibt keine zurückgenommene Ankündigung."
            rows={announcements.filter((item) => item.withdrawn)} onDelete={setDeleting} />
        </>
      )}
      <DeleteAnnouncementDialog announcement={deleting} onClose={() => setDeleting(null)} onChanged={() => router.refresh()} />
    </>
  );
}

function AnnouncementTable({ id, title, empty, rows, onDelete }: {
  id: string; title: string; empty: string; rows: readonly AnnouncementRow[]; onDelete: (item: DialogAnnouncement) => void;
}) {
  return (
    <section className="panel" id={id} aria-labelledby={`${id}-title`}>
      <div className="panel-heading">
        <h2 id={`${id}-title`}>{title}</h2>
      </div>
      <div className="panel-content">
        {rows.length === 0 ? (
          <p>{empty}</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table data-table-cards">
              <caption className="visually-hidden">{title}</caption>
              <thead>
                <tr><th scope="col">Titel</th><th scope="col">Autor</th><th scope="col">Zuletzt geändert</th><th scope="col">Aktionen</th></tr>
              </thead>
              <tbody>
                {rows.map((item) => (
                  <tr key={item.id}>
                    <th scope="row"><a href={`/announcements/${item.id}`}>{item.title}</a></th>
                    <td data-label="Autor">{item.authorName}</td>
                    <td data-label="Zuletzt geändert">{item.updatedAt}</td>
                    <td>
                      <div className="row-actions">
                        <IconLink href={`/admin/announcements/${item.id}/edit`} label={`Bearbeiten: ${item.title}`}><EditIcon /></IconLink>
                        <form action={`/admin/api/announcements/${item.id}`} method="post">
                          <input type="hidden" name="intent" value={item.withdrawn ? 'restore' : 'withdraw'} />
                          <Button type="submit">
                            {item.withdrawn ? 'Erneut veröffentlichen' : 'Zurücknehmen'}
                            <span className="visually-hidden">: {item.title}</span>
                          </Button>
                        </form>
                        <IconButton danger label={`Löschen: ${item.title}`} onClick={() => onDelete(item)}><TrashIcon /></IconButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
