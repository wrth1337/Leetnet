'use client';

import { useState, type FormEvent } from 'react';
import { categoryAccessLevels } from '@/domain/category-grants';
import { maximumCategoryNameLength } from '@/domain/category-name';
import type { CategoryAccess } from '@/domain/file-permissions';
import { formatFileCount } from '@/domain/file-size';
import { Button } from '@/ui/components/button';
import { Dialog, useDialogBusy } from '@/ui/components/dialog';
import { FormField } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';
import { Select } from '@/ui/components/select';
import type { Category, CategoryGroup } from './categories-view';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { postForm } from '@/ui/components/post-form';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

type CategoryDialogProps = { category: Category | null; onClose: () => void; onChanged: () => void };

const categoryUrl = (id: string) => `/admin/api/file-categories/${id}`;

export function CreateCategoryDialog({ open, onClose, onChanged }: { open: boolean; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().adminContent.categories;
  return (
    <Dialog open={open} title={texts.createTitle} onClose={onClose}>
      <CreateBody onClose={onClose} onChanged={onChanged} />
    </Dialog>
  );
}

function CreateBody({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().adminContent.categories;
  const common = useTexts().common;
  const { state, run } = useAction<{ id: string }>('/admin/api/file-categories', onChanged);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(new FormData(event.currentTarget));
  }
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">{texts.created}</Notice>
        <Actions><Button type="button" onClick={onClose}>{common.close}</Button></Actions>
      </>
    );
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'create-category-error' : undefined}>
      <FormField id="create-category-name" name="name" label={texts.nameLabel} type="text"
        maxLength={maximumCategoryNameLength} required />
      {state.kind === 'error' && <Notice kind="error" id="create-category-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{common.cancel}</Button>
        <Button variant="primary" type="submit" disabled={state.kind === 'saving'}>
          {state.kind === 'saving' ? texts.creating : texts.createSubmit}
        </Button>
      </Actions>
    </form>
  );
}

export function RenameCategoryDialog({ category, onClose, onChanged }: CategoryDialogProps) {
  const texts = useTexts().adminContent.categories;
  return (
    <Dialog open={category !== null} title={texts.renameTitle} onClose={onClose}>
      {category && <RenameBody category={category} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function RenameBody({ category, onClose, onChanged }: { category: Category; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().adminContent.categories;
  const common = useTexts().common;
  const { state, run } = useAction<unknown>(categoryUrl(category.id), onChanged);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set('intent', 'rename');
    void run(form);
  }
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">{texts.renamed}</Notice>
        <Actions><Button type="button" onClick={onClose}>{common.close}</Button></Actions>
      </>
    );
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'rename-category-error' : undefined}>
      <FormField id="rename-category-name" name="name" label={texts.newName} type="text" defaultValue={category.name}
        maxLength={maximumCategoryNameLength} required />
      {state.kind === 'error' && <Notice kind="error" id="rename-category-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{common.cancel}</Button>
        <Button variant="primary" type="submit" disabled={state.kind === 'saving'}>{texts.save}</Button>
      </Actions>
    </form>
  );
}

export function CategoryGrantsDialog({ category, groups, onClose, onChanged }: CategoryDialogProps & { groups: readonly CategoryGroup[] }) {
  const texts = useTexts().adminContent.categories;
  return (
    <Dialog open={category !== null} title={texts.grantsTitle} onClose={onClose}>
      {category && <GrantsBody category={category} groups={groups} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

// Every choice is saved right away; the dialog shows the outcome.
function GrantsBody({ category, groups, onClose, onChanged }: {
  category: Category; groups: readonly CategoryGroup[]; onClose: () => void; onChanged: () => void;
}) {
  const language = useLanguage();
  const texts = useTexts().adminContent.categories;
  const common = useTexts().common;
  const options = categoryAccessLevels(language).map(({ key, label }) => ({ value: key, label }));
  const [chosen, setChosen] = useState<Record<string, CategoryAccess>>(() =>
    Object.fromEntries(category.grants.map((grant) => [grant.groupId, grant.access])));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  useDialogBusy(saving);

  async function change(group: CategoryGroup, access: CategoryAccess) {
    const before = chosen[group.id] ?? 'none';
    setChosen((current) => ({ ...current, [group.id]: access }));
    setSaving(true);
    setMessage(null);
    const form = intentForm('grant');
    form.set('groupId', group.id);
    form.set('access', access);
    const { ok, data } = await postForm(categoryUrl(category.id), form);
    setSaving(false);
    if (ok) {
      setMessage({ kind: 'success', text: texts.grantSaved(group.name) });
      onChanged();
    } else {
      setChosen((current) => ({ ...current, [group.id]: before }));
      setMessage({ kind: 'error', text: data.error ?? texts.grantFailed });
    }
  }

  return (
    <>
      <p>{texts.grantsIntro(category.name)}</p>
      {groups.map((group) => (
        <Select key={group.id} id={`category-grant-${group.id}`} label={group.name} options={options} disabled={saving}
          value={chosen[group.id] ?? 'none'} onChange={(value) => void change(group, value as CategoryAccess)} />
      ))}
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      <Actions><Button type="button" disabled={saving} onClick={onClose}>{common.close}</Button></Actions>
    </>
  );
}

export function DeleteCategoryDialog({ category, onClose, onChanged }: CategoryDialogProps) {
  const texts = useTexts().adminContent.categories;
  return (
    <Dialog open={category !== null} title={texts.deleteTitle(category?.name ?? '')} size="sm"
      onClose={onClose}>
      {category && <DeleteBody category={category} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function DeleteBody({ category, onClose, onChanged }: { category: Category; onClose: () => void; onChanged: () => void }) {
  const language = useLanguage();
  const texts = useTexts().adminContent.categories;
  const common = useTexts().common;
  const { state, run } = useAction<unknown>(categoryUrl(category.id), onChanged);
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">{texts.deleted}</Notice>
        <Actions><Button type="button" onClick={onClose}>{common.close}</Button></Actions>
      </>
    );
  }
  // A category with files offers no deletion.
  if (category.fileCount > 0) {
    return (
      <>
        <p>{texts.notEmpty(category.name, formatFileCount(language, category.fileCount))}</p>
        <Actions><Button type="button" onClick={onClose}>{common.close}</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>{texts.deleteQuestion(category.name)}</p>
      {state.kind === 'error' && <Notice kind="error" id="delete-category-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{common.cancel}</Button>
        <Button variant="danger" type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('delete'))}>
          {texts.deleteConfirm}
        </Button>
      </Actions>
    </>
  );
}
