'use client';

import { Dialog } from '@/ui/components/dialog';
import { Button } from '@/ui/components/button';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { Notice } from '@/ui/components/notice';

export type DialogAnnouncement = { id: string; title: string };

export function DeleteAnnouncementDialog({ announcement, onClose, onChanged }: {
  announcement: DialogAnnouncement | null; onClose: () => void; onChanged: () => void;
}) {
  return (
    <Dialog open={announcement !== null} title="Ankündigung löschen" size="sm" onClose={onClose}>
      {announcement && <DeleteBody announcement={announcement} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function DeleteBody({ announcement, onClose, onChanged }: { announcement: DialogAnnouncement; onClose: () => void; onChanged: () => void }) {
  const { state, run } = useAction<unknown>(`/admin/api/announcements/${announcement.id}`, onChanged);
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">Die Ankündigung „{announcement.title}“ wurde gelöscht.</Notice>
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>Ankündigung „{announcement.title}“ endgültig löschen? Auch ihre Kommentare werden gelöscht. Das lässt sich nicht rückgängig machen. Zum bloßen Ausblenden von der Startseite gibt es „Zurücknehmen“.</p>
      {state.kind === 'error' && <Notice kind="error" id="delete-announcement-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>Abbrechen</Button>
        <Button variant="danger" type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('delete'))}>Endgültig löschen</Button>
      </Actions>
    </>
  );
}
