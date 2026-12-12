'use client';

import { lazyDialog } from '@/ui/components/lazy-dialog';
import { useFeatures } from '@/ui/features';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { GroupColor } from '@/domain/group-colors';
import { categoryAccessLabel } from '@/domain/category-grants';
import { formatFileCount, formatFileSize } from '@/domain/file-size';
import { Avatar } from '@/ui/components/avatar';
import { Button } from '@/ui/components/button';
import { Chips } from '@/ui/components/chip';
import { GroupChip, GroupTag } from '@/ui/components/group-chip';
import { DetailPanel } from '@/ui/components/detail-panel';
import { EmptyState } from '@/ui/components/empty-state';
import { ListRow } from '@/ui/components/list-row';
import { Notice } from '@/ui/components/notice';
import { useListSelection } from '@/ui/components/use-list-selection';
import { EditIcon, FilesIcon, MoveDownIcon, MoveUpIcon, PermissionsIcon, TrashIcon } from '@/ui/icons';
import { AdminHeader } from './admin-header';
import { FilesTabs } from './files-tabs';
import { intentForm } from '@/ui/components/dialog-action';
import { postForm } from '@/ui/components/post-form';
import type { Language } from '@/domain/i18n/languages';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

const CategoryGrantsDialog = lazyDialog(() => import('./category-dialogs').then((m) => m.CategoryGrantsDialog), (props) => props.category !== null);
const CreateCategoryDialog = lazyDialog(() => import('./category-dialogs').then((m) => m.CreateCategoryDialog), (props) => props.open);
const DeleteCategoryDialog = lazyDialog(() => import('./category-dialogs').then((m) => m.DeleteCategoryDialog), (props) => props.category !== null);
const RenameCategoryDialog = lazyDialog(() => import('./category-dialogs').then((m) => m.RenameCategoryDialog), (props) => props.category !== null);

export type Category = {
  id: string; name: string; fileCount: number; totalBytes: number;
  grants: readonly { groupId: string; access: 'download' | 'upload' }[];
};
export type CategoryGroup = { id: string; name: string; color: GroupColor };

type Props = {
  data: { categories: readonly Category[]; groups: readonly CategoryGroup[] } | null;
  storage: { usedBytes: number; freeBytes: number } | null;
};

type OpenDialog = { kind: 'create' } | { kind: 'rename' | 'grants' | 'delete'; category: Category } | null;

// One entry per group with access, as "Orga: Herunterladen"; without any, only admins reach the category.
function grantsOf(language: Language, category: Category, groups: readonly CategoryGroup[]) {
  return groups.flatMap((group) => {
    const access = category.grants.find((grant) => grant.groupId === group.id)?.access;
    return access ? [{ id: group.id, color: group.color, text: `${group.name}: ${categoryAccessLabel(language, access)}` }] : [];
  });
}

// In the list the grants stand below the name of the category.
function GrantSummary({ category, groups }: { category: Category; groups: readonly CategoryGroup[] }) {
  const grants = grantsOf(useLanguage(), category, groups);
  const texts = useTexts().adminContent.categories;
  if (grants.length === 0) return texts.adminsOnly;
  return <span className="chips">{grants.map((grant) => <GroupTag key={grant.id} color={grant.color}>{grant.text}</GroupTag>)}</span>;
}

function GrantValues({ item, groups }: { item: Category; groups: readonly CategoryGroup[] }) {
  const texts = useTexts().adminContent.categories;
  const grants = grantsOf(useLanguage(), item, groups);
  if (grants.length === 0) return texts.adminsOnly;
  return <Chips label={texts.grantsOf(item.name)}>{grants.map((grant) => <GroupChip key={grant.id} color={grant.color}>{grant.text}</GroupChip>)}</Chips>;
}

export function CategoriesView({ data, storage }: Props) {
  const language = useLanguage();
  const texts = useTexts().adminContent.categories;
  const router = useRouter();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  // Switched off, the view only shows: the server refuses every change.
  const locked = !useFeatures().has('files');
  const [moving, setMoving] = useState(false);
  // A failed move belongs to the category it was tried on.
  const [moveError, setMoveError] = useState<{ id: string; text: string } | null>(null);
  const selection = useListSelection(data?.categories ?? [], '/admin/files');
  const selected = selection.selected;
  const position = data && selected ? data.categories.findIndex((category) => category.id === selected.id) : -1;
  const refresh = () => router.refresh();
  const close = () => setDialog(null);
  // The dialog shows the category as it was last loaded; after a deletion it keeps the one it was opened with.
  const chosen = (kind: 'rename' | 'grants' | 'delete') => dialog?.kind === kind
    ? data?.categories.find((category) => category.id === dialog.category.id) ?? dialog.category : null;

  // Moving needs no dialog: it is undone with the other arrow.
  async function move(category: Category, direction: 'up' | 'down') {
    if (moving) return;
    setMoving(true);
    setMoveError(null);
    const form = intentForm('move');
    form.set('direction', direction);
    const { ok, data: result } = await postForm(`/admin/api/file-categories/${category.id}`, form);
    if (!ok) setMoveError({ id: category.id, text: result.error ?? texts.moveFailed });
    refresh();
    setMoving(false);
  }

  return (
    <div className="admin-split" data-view={selected ? 'detail' : 'list'}>
      <div className="admin-column">
        <AdminHeader view="files" count={data?.categories.length}
          action={data && <Button variant="primary" type="button" disabled={locked} onClick={() => setDialog({ kind: 'create' })}>{texts.create}</Button>} />
        <FilesTabs current="categories" />
        {storage === null ? (
          <Notice kind="error">{texts.storageFailed}</Notice>
        ) : <StorageUsage {...storage} />}
        {data === null ? (
          <Notice kind="error">{texts.loadFailed}</Notice>
        ) : (
          <>
            <p className="admin-hint">{texts.hint}</p>
            {data.categories.length === 0 && <EmptyState compact>{texts.empty}</EmptyState>}
            <ul className="list-rows" aria-label={texts.listLabel} ref={selection.listRef} tabIndex={-1}>
              {data.categories.map((category) => (
                <ListRow key={category.id} {...selection.rowLink(category.id)} current={category.id === selected?.id}
                  leading={<Avatar><FilesIcon /></Avatar>}
                  title={category.name}
                  meta={<GrantSummary category={category} groups={data.groups} />}
                  trailing={<span className="list-row-number">{formatFileCount(language, category.fileCount)} · {formatFileSize(language, category.totalBytes)}</span>} />
              ))}
            </ul>
          </>
        )}
      </div>
      {data && selected && (
        <DetailPanel key={selected.id} title={selected.name} headingRef={selection.headingRef}
          back={selection.back} onClose={selection.close}
          avatar={<Avatar size="lg"><FilesIcon /></Avatar>}
          properties={[
            { term: texts.filesTerm, value: formatFileCount(language, selected.fileCount) },
            { term: texts.sizeTerm, value: formatFileSize(language, selected.totalBytes) },
            { term: texts.positionTerm, value: texts.position(position + 1, data.categories.length) },
            {
              term: texts.grantsTerm,
              value: <GrantValues item={selected} groups={data.groups} />,
            },
          ]}
          actions={(
            <>
              <Button type="button" disabled={locked || position === 0} onClick={() => void move(selected, 'up')}><MoveUpIcon />{texts.moveUp}</Button>
              <Button type="button" disabled={locked || position === data.categories.length - 1} onClick={() => void move(selected, 'down')}>
                <MoveDownIcon />{texts.moveDown}
              </Button>
              <Button type="button" disabled={locked} onClick={() => setDialog({ kind: 'grants', category: selected })}><PermissionsIcon />{texts.changeGrants}</Button>
              <Button type="button" disabled={locked} onClick={() => setDialog({ kind: 'rename', category: selected })}><EditIcon />{texts.rename}</Button>
              <Button variant="danger" type="button" disabled={locked} onClick={() => {
                // The dialog decides on the current number of files.
                refresh();
                setDialog({ kind: 'delete', category: selected });
              }}><TrashIcon />{texts.delete}</Button>
            </>
          )}>
          {moveError?.id === selected.id && <Notice kind="error">{moveError.text}</Notice>}
        </DetailPanel>
      )}
      <CreateCategoryDialog open={dialog?.kind === 'create'} onClose={close} onChanged={refresh} />
      <CategoryGrantsDialog category={chosen('grants')} groups={data?.groups ?? []} onClose={close} onChanged={refresh} />
      <RenameCategoryDialog category={chosen('rename')} onClose={close} onChanged={refresh} />
      <DeleteCategoryDialog category={chosen('delete')} onClose={close} onChanged={refresh} />
    </div>
  );
}

function StorageUsage({ usedBytes, freeBytes }: { usedBytes: number; freeBytes: number }) {
  const language = useLanguage();
  const texts = useTexts().adminContent.categories;
  const text = texts.storageUsage(formatFileSize(language, usedBytes), formatFileSize(language, freeBytes));
  return (
    <div className="storage-usage">
      <meter aria-label={texts.storageLabel} aria-valuetext={text} min={0} value={usedBytes}
        // An empty meter needs a maximum above zero.
        max={Math.max(usedBytes + freeBytes, 1)} />
      <p>{text}</p>
    </div>
  );
}
