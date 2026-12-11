'use client';

import { useFeatures } from '@/ui/features';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, ButtonLink } from '@/ui/components/button';
import { RowMenu } from '@/ui/components/row-menu';
import { StatusDot } from '@/ui/components/status-dot';
import { EditIcon, MoveDownIcon, MoveUpIcon, PagesIcon, TrashIcon } from '@/ui/icons';
import { AdminHeader } from './admin-header';
import { DeletePageDialog, type DialogPage } from './page-dialogs';
import type { FormFailureCode } from '@/domain/form-failure';
import { FormFailureNotice } from '@/ui/components/form-failure-notice';
import { Notice } from '@/ui/components/notice';
import { EmptyState } from '@/ui/components/empty-state';
import { AppLink } from '@/ui/components/app-link';
import { PageReaders } from '@/ui/page-readers';
import type { GroupColor } from '@/domain/group-colors';

type PageRow = DialogPage & {
  authorName: string; updatedAt: string; inNavigation: boolean;
  // Set for subpages.
  parentTitle: string | null;
  canMoveUp: boolean; canMoveDown: boolean;
  readers: readonly { id: string; name: string; color: GroupColor }[];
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
  // Switched off, the view only shows: the server refuses every change.
  const locked = !useFeatures().has('pages');

  return (
    <>
      <AdminHeader view="pages" count={pages?.length}
        action={locked
          ? <Button variant="primary" type="button" disabled>Neue Seite</Button>
          : <ButtonLink variant="primary" href="/admin/pages/new">Neue Seite</ButtonLink>} />
      <section className="admin-section" id="admin-pages" aria-label="Seiten">
        {navigationStatus === 'saved' && <Notice kind="success">Die Navigation wurde gespeichert.</Notice>}
        {orderStatus === 'saved' && <Notice kind="success">Die Reihenfolge wurde gespeichert.</Notice>}
        <FormFailureNotice code={failure} />
        {pages === null ? (
          <Notice kind="error">Die Seiten konnten nicht geladen werden. Lade die Ansicht erneut.</Notice>
        ) : pages.length === 0 ? (
          <EmptyState compact>Es gibt noch keine Seiten.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table data-table-cards">
              <caption className="visually-hidden">Seiten</caption>
              <thead>
                <tr>
                  <th scope="col">Titel</th><th scope="col">Autor</th><th scope="col">Zuletzt geändert</th>
                  <th scope="col">Navigation</th><th scope="col" className="data-actions">Aktionen</th>
                </tr>
              </thead>
              <tbody>
                {pages.map((page) => (
                  <tr key={page.id}>
                    <th scope="row" className={page.parentTitle === null ? undefined : 'subpage-title'}>
                      <AppLink href={`/pages/${page.id}`}>{page.title}</AppLink>
                      {page.parentTitle !== null && <span className="visually-hidden"> (Unterseite von {page.parentTitle})</span>}
                      <PageReaders readers={page.readers} />
                    </th>
                    <td data-label="Autor">{page.authorName}</td>
                    <td data-label="Zuletzt geändert">{page.updatedAt}</td>
                    <td data-label="Navigation">
                      {page.parentTitle !== null ? <span>Unterseite von „{page.parentTitle}“</span> : page.inNavigation
                        ? <StatusDot tone="success">In der Navigation</StatusDot>
                        : <StatusDot>Nicht in der Navigation</StatusDot>}
                    </td>
                    <td className="data-actions">
                      {!locked && <RowMenu name={page.title}>
                        <li>
                          <AppLink href={`/admin/pages/${page.id}/edit`} aria-label={`Bearbeiten: ${page.title}`}><EditIcon />Bearbeiten</AppLink>
                        </li>
                        {page.parentTitle === null && (
                          <li>
                            <form action={`/admin/api/pages/${page.id}`} method="post">
                              <input type="hidden" name="navigation" value={page.inNavigation ? 'remove' : 'add'} />
                              <button type="submit" aria-label={`${page.inNavigation ? 'Aus Navigation entfernen' : 'In Navigation aufnehmen'}: ${page.title}`}>
                                <PagesIcon />{page.inNavigation ? 'Aus Navigation entfernen' : 'In Navigation aufnehmen'}
                              </button>
                            </form>
                          </li>
                        )}
                        {(page.parentTitle !== null || page.inNavigation) && moves.map(({ direction, label, Icon, allowed }) => (
                          <li key={direction}>
                            <form action={`/admin/api/pages/${page.id}`} method="post">
                              <input type="hidden" name="move" value={direction} />
                              <button type="submit" disabled={!page[allowed]} aria-label={`${label}: ${page.title}`}><Icon />{label}</button>
                            </form>
                          </li>
                        ))}
                        <li>
                          <button type="button" className="menu-danger" aria-label={`Löschen: ${page.title}`} onClick={() => setDeleting(page)}>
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
      <DeletePageDialog page={deleting} onClose={() => setDeleting(null)} onChanged={() => router.refresh()} />
    </>
  );
}
