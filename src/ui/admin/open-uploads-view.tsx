'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formatFileSize } from '@/domain/file-size';
import type { FormFailureCode } from '@/domain/form-failure';
import { uploadMaxFileMbRange } from '@/domain/upload-reservation';
import { Button } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { EmptyState } from '@/ui/components/empty-state';
import { FormField } from '@/ui/components/form';
import { FormFailureNotice } from '@/ui/components/form-failure-notice';
import { Notice } from '@/ui/components/notice';
import { RowMenu } from '@/ui/components/row-menu';
import { useFeatures } from '@/ui/features';
import { CloseIcon } from '@/ui/icons';
import { AdminHeader } from './admin-header';
import { FilesTabs } from './files-tabs';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

type UploadRow = {
  id: string; name: string; categoryName: string; nickname: string; size: number; receivedBytes: number;
  lastActivityAt: string; lastActivity: string;
};

type LimitProps = { maxFileMb: number | null; status?: 'saved' | 'invalid'; failure?: FormFailureCode };

export function OpenUploadsView({ uploads, ...limit }: { uploads: readonly UploadRow[] | null } & LimitProps) {
  const language = useLanguage();
  const allTexts = useTexts();
  const texts = allTexts.adminContent.uploads;
  const router = useRouter();
  const [cancelling, setCancelling] = useState<UploadRow | null>(null);

  return (
    <>
      {/* No count in the title: on the other tab it would count categories. */}
      <div className="admin-head">
        <AdminHeader view="files" />
        <FilesTabs current="uploads" />
      </div>
      <section className="admin-section" aria-labelledby="open-uploads-title">
        <h2 id="open-uploads-title">{texts.title}</h2>
        {uploads === null ? (
          <Notice kind="error">{texts.loadFailed}</Notice>
        ) : uploads.length === 0 ? (
          <EmptyState compact>{texts.empty}</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table data-table-cards">
              <caption className="visually-hidden">{texts.title}</caption>
              <thead>
                <tr>
                  <th scope="col">{texts.file}</th><th scope="col">{texts.account}</th><th scope="col">{texts.size}</th><th scope="col">{texts.progress}</th>
                  <th scope="col">{texts.lastActivity}</th><th scope="col" className="data-actions">{texts.actions}</th>
                </tr>
              </thead>
              <tbody>
                {uploads.map((upload) => (
                  <tr key={upload.id}>
                    <th scope="row" className="upload-file">
                      {upload.name}
                      <span>{texts.inCategory(upload.categoryName)}</span>
                    </th>
                    <td data-label={texts.account}>{upload.nickname}</td>
                    <td data-label={texts.size} className="upload-figure">{formatFileSize(language, upload.size)}</td>
                    <td data-label={texts.progress} className="upload-state">
                      <progress className="upload-progress" aria-label={texts.progressOf(upload.name)}
                        // An empty bar needs a maximum above zero.
                        max={Math.max(upload.size, 1)} value={upload.receivedBytes} />
                      <span className="upload-figure">
                        {upload.receivedBytes === 0 ? texts.notStarted
                          : allTexts.files.sentOfTotal(formatFileSize(language, upload.receivedBytes), formatFileSize(language, upload.size))}
                      </span>
                    </td>
                    <td data-label={texts.lastActivity} className="upload-figure">
                      <time dateTime={upload.lastActivityAt}>{upload.lastActivity}</time>
                    </td>
                    <td className="data-actions">
                      <RowMenu name={upload.name}>
                        <li>
                          <button type="button" className="menu-danger" aria-label={texts.cancelLabel(upload.name)}
                            onClick={() => setCancelling(upload)}>
                            <CloseIcon />{texts.cancel}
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
      <LimitForm {...limit} />
      <Dialog open={cancelling !== null} title={texts.cancelTitle(cancelling?.name ?? '')} size="sm"
        // Also after a failure: the upload may have ended meanwhile.
        onClose={() => { setCancelling(null); router.refresh(); }}>
        {cancelling && <CancelBody upload={cancelling} onClose={() => { setCancelling(null); router.refresh(); }}
          onChanged={() => router.refresh()} />}
      </Dialog>
    </>
  );
}

function LimitForm({ maxFileMb, status, failure }: LimitProps) {
  const texts = useTexts().adminContent.uploads;
  const locked = !useFeatures().has('files');
  return (
    <section className="admin-section admin-form" id="upload-limit" aria-labelledby="upload-limit-title">
      <h2 id="upload-limit-title">{texts.settings}</h2>
      {status === 'saved' && <Notice kind="success">{texts.saved}</Notice>}
      <FormFailureNotice code={failure} />
      {maxFileMb === null ? (
        <Notice kind="error">{texts.settingsLoadFailed}</Notice>
      ) : (
        <form action="/admin/api/upload-settings" method="post">
          <FormField id="upload-max-file" name="maxFileMb" label={texts.maxFile.label} help={texts.maxFile.help} type="number" step={1}
            min={uploadMaxFileMbRange.min} max={uploadMaxFileMbRange.max} defaultValue={maxFileMb} required
            error={status === 'invalid' ? texts.invalid : undefined} />
          <div className="admin-form-actions"><Button variant="primary" type="submit" disabled={locked}>{texts.save}</Button></div>
        </form>
      )}
    </section>
  );
}

function CancelBody({ upload, onClose, onChanged }: { upload: UploadRow; onClose: () => void; onChanged: () => void }) {
  const language = useLanguage();
  const texts = useTexts().adminContent.uploads;
  const common = useTexts().common;
  const { state, run } = useAction<unknown>(`/admin/api/uploads/${upload.id}`, onChanged);
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">{texts.cancelled}</Notice>
        <Actions><Button type="button" onClick={onClose}>{common.close}</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>{texts.cancelQuestion(upload.nickname)}{' '}
        {upload.receivedBytes > 0 && <>{texts.cancelReceived(formatFileSize(language, upload.receivedBytes))} </>}
        {texts.cancelRest}</p>
      {state.kind === 'error' && <Notice kind="error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{texts.back}</Button>
        <Button variant="danger" type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('cancel'))}>
          {texts.cancelConfirm}
        </Button>
      </Actions>
    </>
  );
}
