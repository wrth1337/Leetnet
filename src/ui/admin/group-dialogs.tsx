'use client';

import type { FormEvent } from 'react';
import { defaultGroupColor } from '@/domain/group-colors';
import { maximumGroupNameLength } from '@/domain/group-name';
import { ColorSwatches } from '@/ui/components/color-swatches';
import { Dialog } from '@/ui/components/dialog';
import { Button } from '@/ui/components/button';
import { FormField } from '@/ui/components/form';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { Notice } from '@/ui/components/notice';
import { plural } from '@/domain/i18n/plural';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

export type DialogGroup = { id: string; name: string; memberCount: number; soleReaderOf: readonly string[]; soleAudienceOf: readonly string[] };

const groupUrl = (id: string) => `/admin/api/groups/${id}`;

export function CreateGroupDialog({ open, onClose, onChanged, onCreated }: {
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
  onCreated: (id: string) => void;
}) {
  const texts = useTexts().admin.groupDialogs;
  return (
    <Dialog open={open} title={texts.createTitle} onClose={onClose}>
      <CreateBody onClose={onClose} onChanged={onChanged} onCreated={onCreated} />
    </Dialog>
  );
}

function CreateBody({ onClose, onChanged, onCreated }: { onClose: () => void; onChanged: () => void; onCreated: (id: string) => void }) {
  const texts = useTexts().admin.groupDialogs;
  const { state, run } = useAction<{ id: string }>('/admin/api/groups', onChanged);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(new FormData(event.currentTarget));
  }
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">{texts.created}</Notice>
        <Actions><Button type="button" onClick={() => { onCreated(state.data.id); onClose(); }}>{texts.open}</Button></Actions>
      </>
    );
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'create-group-error' : undefined}>
      <FormField id="create-group-name" name="name" label={texts.name} type="text" maxLength={maximumGroupNameLength} required />
      <ColorSwatches name="color" defaultValue={defaultGroupColor} />
      {state.kind === 'error' && <Notice kind="error" id="create-group-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{texts.cancel}</Button>
        <Button type="submit" disabled={state.kind === 'saving'}>{state.kind === 'saving' ? texts.creating : texts.submitCreate}</Button>
      </Actions>
    </form>
  );
}

export function RenameGroupDialog({ group, onClose, onChanged }: {
  group: DialogGroup | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const texts = useTexts().admin.groupDialogs;
  return (
    <Dialog open={group !== null} title={texts.renameTitle} onClose={onClose}>
      {group && <RenameBody group={group} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function RenameBody({ group, onClose, onChanged }: { group: DialogGroup; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().admin.groupDialogs;
  const { state, run } = useAction<unknown>(groupUrl(group.id), onChanged);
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
        <Actions><Button type="button" onClick={onClose}>{texts.close}</Button></Actions>
      </>
    );
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'rename-group-error' : undefined}>
      <FormField id="rename-group-name" name="name" label={texts.newName} type="text" defaultValue={group.name}
        maxLength={maximumGroupNameLength} required />
      {state.kind === 'error' && <Notice kind="error" id="rename-group-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{texts.cancel}</Button>
        <Button type="submit" disabled={state.kind === 'saving'}>{texts.save}</Button>
      </Actions>
    </form>
  );
}

// "no members", "1 member", "5 members".
function useMembersText() {
  const language = useLanguage();
  const forms = useTexts().admin.groupDialogs.members;
  return (count: number) => count === 0 ? forms.zero : plural(language, count, forms)(count);
}

export function DeleteGroupDialog({ group, onClose, onChanged }: {
  group: DialogGroup | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const texts = useTexts().admin.groupDialogs;
  return (
    <Dialog open={group !== null} title={texts.deleteTitle} size="sm" onClose={onClose}>
      {group && <DeleteBody group={group} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}


function DeleteBody({ group, onClose, onChanged }: { group: DialogGroup; onClose: () => void; onChanged: () => void }) {
  const language = useLanguage();
  const texts = useTexts().admin.groupDialogs;
  const membersText = useMembersText();
  const { state, run } = useAction<{ removedMembers: number }>(groupUrl(group.id), onChanged);
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">{state.data.removedMembers === 0 ? texts.deleted.zero : plural(language, state.data.removedMembers, texts.deleted)(state.data.removedMembers)}</Notice>
        <Actions><Button type="button" onClick={onClose}>{texts.close}</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>{texts.deleteQuestion(group.name, membersText(group.memberCount))}</p>
      {group.soleReaderOf.length > 0 && (
        <Notice kind="info">
          {texts.soleReader(group.soleReaderOf.map(texts.quoted).join(', '))}
        </Notice>
      )}
      {group.soleAudienceOf.length > 0 && (
        <Notice kind="info">
          {texts.soleAudience(group.soleAudienceOf.map(texts.quoted).join(', '))}
        </Notice>
      )}
      {state.kind === 'error' && <Notice kind="error" id="delete-group-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{texts.cancel}</Button>
        <Button variant="danger" type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('delete'))}>{texts.confirmDelete}</Button>
      </Actions>
    </>
  );
}
