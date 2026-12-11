'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formatFileSize } from '@/domain/file-size';
import { Button } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { EmptyState } from '@/ui/components/empty-state';
import { Notice } from '@/ui/components/notice';
import { RowMenu } from '@/ui/components/row-menu';
import { CloseIcon } from '@/ui/icons';
import { AdminHeader } from './admin-header';
import { FilesTabs } from './files-tabs';
import { useLanguage } from '@/ui/i18n/language-provider';

type UploadRow = {
  id: string; name: string; categoryName: string; nickname: string; size: number; receivedBytes: number;
  lastActivityAt: string; lastActivity: string;
};

export function OpenUploadsView({ uploads }: { uploads: readonly UploadRow[] | null }) {
  const language = useLanguage();
  const router = useRouter();
  const [cancelling, setCancelling] = useState<UploadRow | null>(null);

  return (
    <>
      {/* No count in the title: on the other tab it would count categories. */}
      <div className="admin-head">
        <AdminHeader view="files" />
        <FilesTabs current="uploads" />
      </div>
      <section className="admin-section" aria-label="Offene Uploads">
        {uploads === null ? (
          <Notice kind="error">Die offenen Uploads konnten nicht geladen werden. Lade die Ansicht erneut.</Notice>
        ) : uploads.length === 0 ? (
          <EmptyState compact>Keine offenen Uploads.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table data-table-cards">
              <caption className="visually-hidden">Offene Uploads</caption>
              <thead>
                <tr>
                  <th scope="col">Datei</th><th scope="col">Konto</th><th scope="col">Größe</th><th scope="col">Fortschritt</th>
                  <th scope="col">Letzte Aktivität</th><th scope="col" className="data-actions">Aktionen</th>
                </tr>
              </thead>
              <tbody>
                {uploads.map((upload) => (
                  <tr key={upload.id}>
                    <th scope="row" className="upload-file">
                      {upload.name}
                      <span>in „{upload.categoryName}“</span>
                    </th>
                    <td data-label="Konto">{upload.nickname}</td>
                    <td data-label="Größe" className="upload-figure">{formatFileSize(language, upload.size)}</td>
                    <td data-label="Fortschritt" className="upload-state">
                      <progress className="upload-progress" aria-label={`Fortschritt von ${upload.name}`}
                        // An empty bar needs a maximum above zero.
                        max={Math.max(upload.size, 1)} value={upload.receivedBytes} />
                      <span className="upload-figure">
                        {upload.receivedBytes === 0 ? 'Noch nicht begonnen'
                          : `${formatFileSize(language, upload.receivedBytes)} von ${formatFileSize(language, upload.size)}`}
                      </span>
                    </td>
                    <td data-label="Letzte Aktivität" className="upload-figure">
                      <time dateTime={upload.lastActivityAt}>{upload.lastActivity}</time>
                    </td>
                    <td className="data-actions">
                      <RowMenu name={upload.name}>
                        <li>
                          <button type="button" className="menu-danger" aria-label={`Abbrechen: ${upload.name}`}
                            onClick={() => setCancelling(upload)}>
                            <CloseIcon />Abbrechen
                          </button>
                        </li>
                      </RowMenu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <Dialog open={cancelling !== null} title={cancelling ? `Upload „${cancelling.name}“ abbrechen` : 'Upload abbrechen'} size="sm"
        // Also after a failure: the upload may have ended meanwhile.
        onClose={() => { setCancelling(null); router.refresh(); }}>
        {cancelling && <CancelBody upload={cancelling} onClose={() => { setCancelling(null); router.refresh(); }}
          onChanged={() => router.refresh()} />}
      </Dialog>
    </>
  );
}

function CancelBody({ upload, onClose, onChanged }: { upload: UploadRow; onClose: () => void; onChanged: () => void }) {
  const language = useLanguage();
  const { state, run } = useAction<unknown>(`/admin/api/uploads/${upload.id}`, onChanged);
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">Der Upload wurde abgebrochen, sein Speicher ist wieder frei.</Notice>
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>Upload von <strong>{upload.nickname}</strong> abbrechen?{' '}
        {upload.receivedBytes > 0 && <>Die bisher übertragenen <span className="upload-figure">{formatFileSize(language, upload.receivedBytes)}</span>{' '}
          werden gelöscht. </>}
        Der für die Datei reservierte Speicher wird frei. Ein neuer Versuch beginnt von vorn.</p>
      {state.kind === 'error' && <Notice kind="error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>Zurück</Button>
        <Button variant="danger" type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('cancel'))}>
          Upload abbrechen
        </Button>
      </Actions>
    </>
  );
}
