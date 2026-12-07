'use client';

import { useId, useRef, useState } from 'react';
import { describeProgress } from '@/domain/transfer-progress';
import { Button } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { ChevronDownIcon, ErrorIcon } from '@/ui/icons';
import {
  canCancel, cancelUpload, chooseFileFor, dismissFinished, resumeUpload, setCollapsed, useUploads, type Upload,
} from './uploads';

// At the bottom of the right column, as long as there are uploads.
export function UploadPanel() {
  const { uploads, collapsed } = useUploads();
  const [asking, setAsking] = useState<number | null>(null);
  const listId = useId();
  if (uploads.length === 0) return null;
  const done = uploads.filter((upload) => upload.status === 'done').length;
  const settled = uploads.some((upload) => upload.status === 'done' || upload.status === 'rejected');
  // An upload that finished meanwhile cannot be cancelled any more: the question goes away.
  const asked = uploads.find((upload) => upload.key === asking && canCancel(upload));
  return (
    <section className="upload-panel" aria-label="Uploads">
      <div className="upload-panel-head">
        <Button type="button" variant="ghost" size="sm" className="upload-panel-toggle"
          aria-expanded={!collapsed} aria-controls={listId} onClick={() => setCollapsed(!collapsed)}>
          <ChevronDownIcon />
          <span role="status">Uploads ({done} von {uploads.length} fertig)</span>
        </Button>
        {settled && <Button type="button" variant="ghost" size="sm" onClick={dismissFinished}>Erledigte ausblenden</Button>}
      </div>
      <ul id={listId} className="upload-list" hidden={collapsed}>
        {uploads.map((upload) => <UploadRow key={upload.key} upload={upload} onCancel={() => setAsking(upload.key)} />)}
      </ul>
      <Dialog open={asked !== undefined} size="sm" title={asked ? `Upload von „${asked.name}“ abbrechen` : ''}
        onClose={() => setAsking(null)}>
        <p className="upload-name">Der Upload von „{asked?.name}“ wird verworfen.</p>
        <div className="dialog-actions">
          {/* The safe action says what stays: nothing is uploading while the upload waits. */}
          <Button type="button" onClick={() => setAsking(null)}>
            {asked?.status === 'interrupted' || asked?.status === 'detached' ? 'Upload behalten' : 'Weiter hochladen'}
          </Button>
          <Button type="button" variant="danger" onClick={() => {
            if (asked) cancelUpload(asked.key);
            setAsking(null);
          }}>Upload abbrechen</Button>
        </div>
      </Dialog>
    </section>
  );
}

function UploadRow({ upload, onCancel }: { upload: Upload; onCancel: () => void }) {
  const { key, name, categoryName, size, sentBytes, status, message, warning } = upload;
  const labelId = useId();
  const input = useRef<HTMLInputElement>(null);
  // An empty file still needs a bar with a length.
  const length = Math.max(size, 1);
  return (
    <li className="upload-row">
      <div className="upload-row-head">
        <p id={labelId}><strong className="upload-name">{name}</strong> <span className="upload-target">nach „{categoryName}“</span></p>
        {status === 'interrupted' && (
          <Button type="button" variant="secondary" size="sm" aria-label={`Upload von ${name} fortsetzen`} onClick={() => resumeUpload(key)}>
            Fortsetzen
          </Button>
        )}
        {status === 'detached' && (
          <>
            <Button type="button" variant="secondary" size="sm" aria-label={`Datei für ${name} wählen`} onClick={() => input.current?.click()}>
              Datei wählen
            </Button>
            <input ref={input} type="file" hidden onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) chooseFileFor(key, file);
              event.currentTarget.value = '';
            }} />
          </>
        )}
        {canCancel(upload) && (
          <Button type="button" variant="ghost" size="sm" aria-label={`Upload von ${name} abbrechen`} onClick={onCancel}>Abbrechen</Button>
        )}
      </div>
      {status === 'rejected'
        ? <p className={warning ? 'upload-message upload-warning' : 'upload-message upload-error'} role="alert"><ErrorIcon />{message}</p>
        : (
          <>
            <progress className="upload-progress" aria-labelledby={labelId} max={length} value={status === 'done' ? length : sentBytes} />
            <UploadMessage upload={upload} />
          </>
        )}
    </li>
  );
}

function UploadMessage({ upload: { size, sentBytes, bytesPerSecond, status, message } }: { upload: Upload }) {
  if (status === 'interrupted') return <p className="upload-message upload-error" role="alert"><ErrorIcon />Unterbrochen</p>;
  // A file that does not continue the upload.
  if (status === 'detached' && message) return <p className="upload-message upload-error" role="alert"><ErrorIcon />{message}</p>;
  return (
    <p className="upload-message">
      {status === 'done' ? 'Fertig'
        : status === 'queued' ? 'Wartet …'
          : status === 'finishing' ? 'Wird abgeschlossen …'
            : status === 'detached' ? `Datei erneut wählen, um fortzusetzen · ${describeProgress(sentBytes, size, null)}`
              : describeProgress(sentBytes, size, bytesPerSecond)}
    </p>
  );
}
