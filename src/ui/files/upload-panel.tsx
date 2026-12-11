'use client';

import { useId, useRef, useState } from 'react';
import type { Texts } from '@/domain/i18n/texts';
import { describeProgress } from '@/domain/transfer-progress';
import { Button } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { ChevronDownIcon, ErrorIcon } from '@/ui/icons';
import {
  canCancel, cancelUpload, chooseFileFor, dismissFinished, resumeUpload, setCollapsed, useUploads, type Upload,
} from './uploads';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

// At the bottom of the right column, as long as there are uploads.
export function UploadPanel() {
  const t = useTexts().files.uploads;
  const { uploads, collapsed } = useUploads();
  const [asking, setAsking] = useState<number | null>(null);
  const listId = useId();
  if (uploads.length === 0) return null;
  const done = uploads.filter((upload) => upload.status === 'done').length;
  const settled = uploads.some((upload) => upload.status === 'done' || upload.status === 'rejected');
  // An upload that finished meanwhile cannot be cancelled any more: the question goes away.
  const asked = uploads.find((upload) => upload.key === asking && canCancel(upload));
  return (
    <section className="upload-panel" aria-label={t.panel}>
      <div className="upload-panel-head">
        <Button type="button" variant="ghost" size="sm" className="upload-panel-toggle"
          aria-expanded={!collapsed} aria-controls={listId} onClick={() => setCollapsed(!collapsed)}>
          <ChevronDownIcon />
          <span role="status">{t.summary(done, uploads.length)}</span>
        </Button>
        {settled && <Button type="button" variant="ghost" size="sm" onClick={dismissFinished}>{t.hideFinished}</Button>}
      </div>
      <ul id={listId} className="upload-list" hidden={collapsed}>
        {uploads.map((upload) => <UploadRow key={upload.key} upload={upload} onCancel={() => setAsking(upload.key)} />)}
      </ul>
      <Dialog open={asked !== undefined} size="sm" title={asked ? t.cancelTitle(asked.name) : ''}
        onClose={() => setAsking(null)}>
        <p className="upload-name">{t.cancelBody(asked?.name ?? '')}</p>
        <div className="dialog-actions">
          {/* The safe action says what stays: nothing is uploading while the upload waits. */}
          <Button type="button" onClick={() => setAsking(null)}>
            {asked?.status === 'interrupted' || asked?.status === 'detached' ? t.keep : t.keepUploading}
          </Button>
          <Button type="button" variant="danger" onClick={() => {
            if (asked) cancelUpload(asked.key);
            setAsking(null);
          }}>{t.cancelConfirm}</Button>
        </div>
      </Dialog>
    </section>
  );
}

function UploadRow({ upload, onCancel }: { upload: Upload; onCancel: () => void }) {
  const t = useTexts().files.uploads;
  const { key, name, categoryName, size, sentBytes, status, warning } = upload;
  const labelId = useId();
  const input = useRef<HTMLInputElement>(null);
  // An empty file still needs a bar with a length.
  const length = Math.max(size, 1);
  return (
    <li className="upload-row">
      <div className="upload-row-head">
        <p id={labelId}><strong className="upload-name">{name}</strong> <span className="upload-target">{t.toCategory(categoryName)}</span></p>
        {status === 'interrupted' && (
          <Button type="button" variant="secondary" size="sm" aria-label={t.resumeLabel(name)} onClick={() => resumeUpload(key)}>
            {t.resume}
          </Button>
        )}
        {status === 'detached' && (
          <>
            <Button type="button" variant="secondary" size="sm" aria-label={t.chooseFileLabel(name)} onClick={() => input.current?.click()}>
              {t.chooseFile}
            </Button>
            <input ref={input} type="file" hidden onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) chooseFileFor(key, file);
              event.currentTarget.value = '';
            }} />
          </>
        )}
        {canCancel(upload) && (
          <Button type="button" variant="ghost" size="sm" aria-label={t.cancelLabel(name)} onClick={onCancel}>{t.cancel}</Button>
        )}
      </div>
      {status === 'rejected'
        ? <p className={warning ? 'upload-message upload-warning' : 'upload-message upload-error'} role="alert"><ErrorIcon />{problemText(t, upload) ?? t.transferFailed}</p>
        : (
          <>
            <progress className="upload-progress" aria-labelledby={labelId} max={length} value={status === 'done' ? length : sentBytes} />
            <UploadMessage upload={upload} />
          </>
        )}
    </li>
  );
}

// What the page itself says about a refused or mismatched upload; the server's own message otherwise.
function problemText(t: Texts['files']['uploads'], { problem, message, name }: Upload) {
  return problem === 'folder' ? t.folder : problem === 'other-file' ? t.otherFile(name) : message;
}

function UploadMessage({ upload }: { upload: Upload }) {
  const language = useLanguage();
  const t = useTexts().files.uploads;
  const { size, sentBytes, bytesPerSecond, status } = upload;
  const problem = problemText(t, upload);
  if (status === 'interrupted') return <p className="upload-message upload-error" role="alert"><ErrorIcon />{t.interrupted}</p>;
  // A file that does not continue the upload.
  if (status === 'detached' && problem) return <p className="upload-message upload-error" role="alert"><ErrorIcon />{problem}</p>;
  return (
    <p className="upload-message">
      {status === 'done' ? t.done
        : status === 'queued' ? t.queued
          : status === 'finishing' ? t.finishing
            : status === 'detached' ? t.chooseAgain(describeProgress(language, sentBytes, size, null))
              : describeProgress(language, sentBytes, size, bytesPerSecond)}
    </p>
  );
}
