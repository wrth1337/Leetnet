'use client';

import { Dialog } from '@/ui/components/dialog';
import { Button } from '@/ui/components/button';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { Notice } from '@/ui/components/notice';
import { useTexts } from '@/ui/i18n/language-provider';

export type DialogPage = { id: string; title: string; subpageTitles: string[] };

export function DeletePageDialog({ page, onClose, onChanged }: { page: DialogPage | null; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().adminContent.pages;
  return (
    <Dialog open={page !== null} title={texts.deleteTitle} size="sm" onClose={onClose}>
      {page && <DeleteBody page={page} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function DeleteBody({ page, onClose, onChanged }: { page: DialogPage; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().adminContent.pages;
  const common = useTexts().common;
  const { state, run } = useAction<unknown>(`/admin/api/pages/${page.id}`, onChanged);
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">{texts.deleted(page.title)}</Notice>
        <Actions><Button type="button" onClick={onClose}>{common.close}</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>{texts.deleteQuestion(page.title)}</p>
      {page.subpageTitles.length > 0 && (
        <>
          <p>{texts.subpagesKept}</p>
          <ul>{page.subpageTitles.map((title, index) => <li key={index}>{title}</li>)}</ul>
        </>
      )}
      {state.kind === 'error' && <Notice kind="error" id="delete-page-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{common.cancel}</Button>
        <Button variant="danger" type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('delete'))}>{texts.deleteConfirm}</Button>
      </Actions>
    </>
  );
}
