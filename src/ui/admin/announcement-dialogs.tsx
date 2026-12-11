'use client';

import { Dialog } from '@/ui/components/dialog';
import { Button } from '@/ui/components/button';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { Notice } from '@/ui/components/notice';
import { useTexts } from '@/ui/i18n/language-provider';

export type DialogAnnouncement = { id: string; title: string };

export function DeleteAnnouncementDialog({ announcement, onClose, onChanged }: {
  announcement: DialogAnnouncement | null; onClose: () => void; onChanged: () => void;
}) {
  const texts = useTexts().adminContent.announcements;
  return (
    <Dialog open={announcement !== null} title={texts.deleteTitle} size="sm" onClose={onClose}>
      {announcement && <DeleteBody announcement={announcement} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function DeleteBody({ announcement, onClose, onChanged }: { announcement: DialogAnnouncement; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().adminContent.announcements;
  const common = useTexts().common;
  const { state, run } = useAction<unknown>(`/admin/api/announcements/${announcement.id}`, onChanged);
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">{texts.deleted(announcement.title)}</Notice>
        <Actions><Button type="button" onClick={onClose}>{common.close}</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>{texts.deleteQuestion(announcement.title)}</p>
      {state.kind === 'error' && <Notice kind="error" id="delete-announcement-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{common.cancel}</Button>
        <Button variant="danger" type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('delete'))}>{texts.deleteConfirm}</Button>
      </Actions>
    </>
  );
}
