'use client';

import { lazyDialog } from '@/ui/components/lazy-dialog';
import { useFeatures } from '@/ui/features';
import { useRouter } from 'next/navigation';
import { useTexts } from '@/ui/i18n/language-provider';
import { useState } from 'react';
import { Button, ButtonLink } from '@/ui/components/button';
import { RowMenu } from '@/ui/components/row-menu';
import { StatusDot } from '@/ui/components/status-dot';
import { EditIcon, MoveDownIcon, MoveUpIcon, PagesIcon, TrashIcon } from '@/ui/icons';
import { AdminHeader } from './admin-header';
import type { DialogPage } from './page-dialogs';
import type { FormFailureCode } from '@/domain/form-failure';
import { FormFailureNotice } from '@/ui/components/form-failure-notice';
import { Notice } from '@/ui/components/notice';
import { EmptyState } from '@/ui/components/empty-state';
import { AppLink } from '@/ui/components/app-link';
import { PageReaders } from '@/ui/page-readers';
import type { GroupColor } from '@/domain/group-colors';

const DeletePageDialog = lazyDialog(() => import('./page-dialogs').then((m) => m.DeletePageDialog), (props) => props.page !== null);

type PageRow = DialogPage & {
  authorName: string; updatedAt: string; inNavigation: boolean;
  // Set for subpages.
  parentTitle: string | null;
  canMoveUp: boolean; canMoveDown: boolean;
  readers: readonly { id: string; name: string; color: GroupColor }[];
};
type Status = 'saved';

const moves = [
  { direction: 'up', label: 'moveUp', Icon: MoveUpIcon, allowed: 'canMoveUp' },
  { direction: 'down', label: 'moveDown', Icon: MoveDownIcon, allowed: 'canMoveDown' },
] as const;

export function PagesView({ pages, navigationStatus, orderStatus, failure }: {
  pages: readonly PageRow[] | null;
  navigationStatus?: Status;
  orderStatus?: Status;
  failure?: FormFailureCode;
}) {
  const texts = useTexts().adminContent.pages;
  const router = useRouter();
  const [deleting, setDeleting] = useState<DialogPage | null>(null);
  // Switched off, the view only shows: the server refuses every change.
  const locked = !useFeatures().has('pages');

  return (
    <>
      <AdminHeader view="pages" count={pages?.length}
        action={locked
          ? <Button variant="primary" type="button" disabled>{texts.create}</Button>
          : <ButtonLink variant="primary" href="/admin/pages/new">{texts.create}</ButtonLink>} />
      <section className="admin-section" id="admin-pages" aria-label={texts.title}>
        {navigationStatus === 'saved' && <Notice kind="success">{texts.navigationSaved}</Notice>}
        {orderStatus === 'saved' && <Notice kind="success">{texts.orderSaved}</Notice>}
        <FormFailureNotice code={failure} />
        {pages === null ? (
          <Notice kind="error">{texts.loadFailed}</Notice>
        ) : pages.length === 0 ? (
          <EmptyState compact>{texts.empty}</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table data-table-cards">
              <caption className="visually-hidden">{texts.title}</caption>
              <thead>
                <tr>
                  <th scope="col">{texts.columnTitle}</th><th scope="col">{texts.author}</th><th scope="col">{texts.changed}</th>
                  <th scope="col">{texts.navigation}</th><th scope="col" className="data-actions">{texts.actions}</th>
                </tr>
              </thead>
              <tbody>
                {pages.map((page) => (
                  <tr key={page.id}>
                    <th scope="row" className={page.parentTitle === null ? undefined : 'subpage-title'}>
                      <AppLink href={`/pages/${page.id}`}>{page.title}</AppLink>
                      {page.parentTitle !== null && <span className="visually-hidden"> {texts.subpageOfHidden(page.parentTitle)}</span>}
                      <PageReaders readers={page.readers} />
                    </th>
                    <td data-label={texts.author}>{page.authorName}</td>
                    <td data-label={texts.changed}>{page.updatedAt}</td>
                    <td data-label={texts.navigation}>
                      {page.parentTitle !== null ? <span>{texts.subpageOf(page.parentTitle)}</span> : page.inNavigation
                        ? <StatusDot tone="success">{texts.inNavigation}</StatusDot>
                        : <StatusDot>{texts.notInNavigation}</StatusDot>}
                    </td>
                    <td className="data-actions">
                      {!locked && <RowMenu name={page.title}>
                        <li>
                          <AppLink href={`/admin/pages/${page.id}/edit`} aria-label={texts.editLabel(page.title)}><EditIcon />{texts.edit}</AppLink>
                        </li>
                        {page.parentTitle === null && (
                          <li>
                            <form action={`/admin/api/pages/${page.id}`} method="post">
                              <input type="hidden" name="navigation" value={page.inNavigation ? 'remove' : 'add'} />
                              <button type="submit" aria-label={texts.withTitle(page.inNavigation ? texts.removeFromNavigation : texts.addToNavigation, page.title)}>
                                <PagesIcon />{page.inNavigation ? texts.removeFromNavigation : texts.addToNavigation}
                              </button>
                            </form>
                          </li>
                        )}
                        {(page.parentTitle !== null || page.inNavigation) && moves.map(({ direction, label, Icon, allowed }) => (
                          <li key={direction}>
                            <form action={`/admin/api/pages/${page.id}`} method="post">
                              <input type="hidden" name="move" value={direction} />
                              <button type="submit" disabled={!page[allowed]} aria-label={texts.withTitle(texts[label], page.title)}><Icon />{texts[label]}</button>
                            </form>
                          </li>
                        ))}
                        <li>
                          <button type="button" className="menu-danger" aria-label={texts.withTitle(texts.delete, page.title)} onClick={() => setDeleting(page)}>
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
      </section>
      <DeletePageDialog page={deleting} onClose={() => setDeleting(null)} onChanged={() => router.refresh()} />
    </>
  );
}
