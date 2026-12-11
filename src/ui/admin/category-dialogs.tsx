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
import { useLanguage } from '@/ui/i18n/language-provider';

type CategoryDialogProps = { category: Category | null; onClose: () => void; onChanged: () => void };

const categoryUrl = (id: string) => `/admin/api/file-categories/${id}`;

export function CreateCategoryDialog({ open, onClose, onChanged }: { open: boolean; onClose: () => void; onChanged: () => void }) {
  return (
    <Dialog open={open} title="Kategorie anlegen" onClose={onClose}>
      <CreateBody onClose={onClose} onChanged={onChanged} />
    </Dialog>
  );
}

function CreateBody({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const { state, run } = useAction<{ id: string }>('/admin/api/file-categories', onChanged);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(new FormData(event.currentTarget));
  }
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">Die Kategorie wurde angelegt. Bis du Freigaben vergibst, sehen sie nur Admins.</Notice>
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'create-category-error' : undefined}>
      <FormField id="create-category-name" name="name" label="Name der Kategorie" type="text"
        maxLength={maximumCategoryNameLength} required />
      {state.kind === 'error' && <Notice kind="error" id="create-category-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>Abbrechen</Button>
        <Button variant="primary" type="submit" disabled={state.kind === 'saving'}>
          {state.kind === 'saving' ? 'Wird angelegt…' : 'Anlegen'}
        </Button>
      </Actions>
    </form>
  );
}

export function RenameCategoryDialog({ category, onClose, onChanged }: CategoryDialogProps) {
  return (
    <Dialog open={category !== null} title="Kategorie umbenennen" onClose={onClose}>
      {category && <RenameBody category={category} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function RenameBody({ category, onClose, onChanged }: { category: Category; onClose: () => void; onChanged: () => void }) {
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
        <Notice kind="success">Die Kategorie wurde umbenannt.</Notice>
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'rename-category-error' : undefined}>
      <FormField id="rename-category-name" name="name" label="Neuer Name" type="text" defaultValue={category.name}
        maxLength={maximumCategoryNameLength} required />
      {state.kind === 'error' && <Notice kind="error" id="rename-category-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>Abbrechen</Button>
        <Button variant="primary" type="submit" disabled={state.kind === 'saving'}>Speichern</Button>
      </Actions>
    </form>
  );
}

export function CategoryGrantsDialog({ category, groups, onClose, onChanged }: CategoryDialogProps & { groups: readonly CategoryGroup[] }) {
  return (
    <Dialog open={category !== null} title="Freigaben" onClose={onClose}>
      {category && <GrantsBody category={category} groups={groups} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

// Every choice is saved right away; the dialog shows the outcome.
function GrantsBody({ category, groups, onClose, onChanged }: {
  category: Category; groups: readonly CategoryGroup[]; onClose: () => void; onChanged: () => void;
}) {
  const language = useLanguage();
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
      setMessage({ kind: 'success', text: `Die Freigabe für „${group.name}“ wurde gespeichert.` });
      onChanged();
    } else {
      setChosen((current) => ({ ...current, [group.id]: before }));
      setMessage({ kind: 'error', text: data.error ?? 'Die Freigabe konnte nicht gespeichert werden.' });
    }
  }

  return (
    <>
      <p>Wer darf in <strong>{category.name}</strong> herunter- oder hochladen? Die Freigaben aller Gruppen eines Kontos
        addieren sich.</p>
      {groups.map((group) => (
        <Select key={group.id} id={`category-grant-${group.id}`} label={group.name} options={options} disabled={saving}
          value={chosen[group.id] ?? 'none'} onChange={(value) => void change(group, value as CategoryAccess)} />
      ))}
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      <Actions><Button type="button" disabled={saving} onClick={onClose}>Schließen</Button></Actions>
    </>
  );
}

export function DeleteCategoryDialog({ category, onClose, onChanged }: CategoryDialogProps) {
  return (
    <Dialog open={category !== null} title={category ? `Kategorie „${category.name}“ löschen` : 'Kategorie löschen'} size="sm"
      onClose={onClose}>
      {category && <DeleteBody category={category} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function DeleteBody({ category, onClose, onChanged }: { category: Category; onClose: () => void; onChanged: () => void }) {
  const language = useLanguage();
  const { state, run } = useAction<unknown>(categoryUrl(category.id), onChanged);
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">Die Kategorie wurde gelöscht.</Notice>
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }
  // A category with files offers no deletion.
  if (category.fileCount > 0) {
    return (
      <>
        <p>Die Kategorie <strong>{category.name}</strong> enthält {formatFileCount(language, category.fileCount)} und kann nicht
          gelöscht werden. Gelöscht werden nur leere Kategorien.</p>
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>Leere Kategorie <strong>{category.name}</strong> löschen? Ihre Freigaben werden ebenfalls entfernt.</p>
      {state.kind === 'error' && <Notice kind="error" id="delete-category-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>Abbrechen</Button>
        <Button variant="danger" type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('delete'))}>
          Endgültig löschen
        </Button>
      </Actions>
    </>
  );
}
