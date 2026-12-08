'use client';

import { Dialog } from '@/ui/components/dialog';
import { Button } from '@/ui/components/button';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { Notice } from '@/ui/components/notice';

export type DialogPage = { id: string; title: string; subpageTitles: string[] };

export function DeletePageDialog({ page, onClose, onChanged }: { page: DialogPage | null; onClose: () => void; onChanged: () => void }) {
  return (
    <Dialog open={page !== null} title="Seite löschen" size="sm" onClose={onClose}>
      {page && <DeleteBody page={page} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function DeleteBody({ page, onClose, onChanged }: { page: DialogPage; onClose: () => void; onChanged: () => void }) {
  const { state, run } = useAction<unknown>(`/admin/api/pages/${page.id}`, onChanged);
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">Die Seite „{page.title}“ wurde gelöscht. Ein Menüeintrag ist damit ebenfalls entfernt.</Notice>
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>Seite „{page.title}“ endgültig löschen? Das lässt sich nicht rückgängig machen. Ein vorhandener Menüeintrag wird ebenfalls entfernt.</p>
      {page.subpageTitles.length > 0 && (
        <>
          <p>Diese Unterseiten bleiben erhalten und werden eigenständige Seiten ohne Menüeintrag:</p>
          <ul>{page.subpageTitles.map((title, index) => <li key={index}>{title}</li>)}</ul>
        </>
      )}
      {state.kind === 'error' && <Notice kind="error" id="delete-page-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>Abbrechen</Button>
        <Button variant="danger" type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('delete'))}>Endgültig löschen</Button>
      </Actions>
    </>
  );
}
