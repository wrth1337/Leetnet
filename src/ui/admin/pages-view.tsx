'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, IconButton, IconLink } from '@/ui/components/form';
import { EditIcon, MoveDownIcon, MoveUpIcon, TrashIcon } from '@/ui/icons';
import { DeletePageDialog, type DialogPage } from './page-dialogs';
import type { FormFailureCode } from '@/domain/form-failure';
import { FormFailureNotice } from '@/ui/components/form-failure-notice';
import { Notice } from '@/ui/components/notice';

type PageRow = DialogPage & {
  authorName: string; updatedAt: string; inNavigation: boolean;
  // Set for subpages.
  parentTitle: string | null;
  canMoveUp: boolean; canMoveDown: boolean;
};
type Status = 'saved';

const moves = [
  { direction: 'up', label: 'Nach oben', Icon: MoveUpIcon, allowed: 'canMoveUp' },
  { direction: 'down', label: 'Nach unten', Icon: MoveDownIcon, allowed: 'canMoveDown' },
] as const;

export function PagesView({ pages, navigationStatus, orderStatus, failure }: {
  pages: readonly PageRow[] | null;
  navigationStatus?: Status;
  orderStatus?: Status;
  failure?: FormFailureCode;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState<DialogPage | null>(null);

  return (
    <section className="panel" id="admin-pages" aria-labelledby="admin-pages-title">
      <div className="panel-heading">
        <h2 id="admin-pages-title">Seiten</h2>
      </div>
      <div className="panel-content">
        <div className="admin-toolbar">
          <span className="admin-toolbar-spacer" />
          <a className="button" href="/admin/pages/new">Neue Seite</a>
        </div>
        {navigationStatus === 'saved' && <Notice kind="success">Die Navigation wurde gespeichert.</Notice>}
        {orderStatus === 'saved' && <Notice kind="success">Die Reihenfolge wurde gespeichert.</Notice>}
        <FormFailureNotice code={failure} />
        {pages === null ? (
          <Notice kind="error">Die Seiten konnten nicht geladen werden. Lade die Ansicht erneut.</Notice>
        ) : pages.length === 0 ? (
          <p>Es gibt noch keine Seiten.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table data-table-cards">
              <caption className="visually-hidden">Seiten</caption>
              <thead>
                <tr>
                  <th scope="col">Titel</th><th scope="col">Autor</th><th scope="col">Zuletzt geändert</th>
                  <th scope="col">Navigation</th><th scope="col">Reihenfolge</th><th scope="col">Aktionen</th>
                </tr>
              </thead>
              <tbody>
                {pages.map((page) => (
                  <tr key={page.id}>
                    <th scope="row" className={page.parentTitle === null ? undefined : 'subpage-title'}>
                      <a href={`/pages/${page.id}`}>{page.title}</a>
                      {page.parentTitle !== null && <span className="visually-hidden"> (Unterseite von {page.parentTitle})</span>}
                    </th>
                    <td data-label="Autor">{page.authorName}</td>
                    <td data-label="Zuletzt geändert">{page.updatedAt}</td>
                    <td data-label="Navigation">
                      {page.parentTitle !== null ? <span>Unterseite von „{page.parentTitle}“</span> : (
                        <form action={`/admin/api/pages/${page.id}`} method="post">
                          <input type="hidden" name="navigation" value={page.inNavigation ? 'remove' : 'add'} />
                          <span>{page.inNavigation ? 'In der Navigation' : 'Nicht in der Navigation'}</span>{' '}
                          <Button type="submit">
                            {page.inNavigation ? 'Aus Navigation entfernen' : 'In Navigation aufnehmen'}
                            <span className="visually-hidden">: {page.title}</span>
                          </Button>
                        </form>
                      )}
                    </td>
                    <td data-label="Reihenfolge">
                      {(page.parentTitle !== null || page.inNavigation) && (
                        <div className="row-actions">
                          {moves.map(({ direction, label, Icon, allowed }) => (
                            <form key={direction} action={`/admin/api/pages/${page.id}`} method="post">
                              <input type="hidden" name="move" value={direction} />
                              <IconButton type="submit" disabled={!page[allowed]} label={`${label}: ${page.title}`}><Icon /></IconButton>
                            </form>
                          ))}
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="row-actions">
                        <IconLink href={`/admin/pages/${page.id}/edit`} label={`Bearbeiten: ${page.title}`}><EditIcon /></IconLink>
                        <IconButton danger label={`Löschen: ${page.title}`} onClick={() => setDeleting(page)}><TrashIcon /></IconButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <DeletePageDialog page={deleting} onClose={() => setDeleting(null)} onChanged={() => router.refresh()} />
    </section>
  );
}
