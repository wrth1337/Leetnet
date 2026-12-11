'use client';

import { useFeatures } from '@/ui/features';
import { useCallback, useEffect, useState } from 'react';
import { downloadLimitRanges, type DownloadLimits } from '@/domain/download-control';
import { formatFileSize } from '@/domain/file-size';
import type { FormFailureCode } from '@/domain/form-failure';
import { formatDuration } from '@/domain/time-format';
import { Button } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { EmptyState } from '@/ui/components/empty-state';
import { FormField } from '@/ui/components/form';
import { FormFailureNotice } from '@/ui/components/form-failure-notice';
import { Notice } from '@/ui/components/notice';
import { RowMenu } from '@/ui/components/row-menu';
import { Skeleton } from '@/ui/components/skeleton';
import { CloseIcon } from '@/ui/icons';
import { AdminHeader } from './admin-header';
import { FilesTabs } from './files-tabs';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

type DownloadRow = {
  id: string; fileName: string; nickname: string; totalBytes: number; sentBytes: number;
  bytesPerSecond: number | null; runningSeconds: number;
};

const refreshMilliseconds = 1000;

// The list as the server has it now, loaded again every second while the tab is visible.
function useRunningDownloads() {
  const [downloads, setDownloads] = useState<readonly DownloadRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      const response = await fetch('/admin/api/downloads', { cache: 'no-store' });
      // Signed out or no longer an admin: the page itself says what to do.
      if (response.status === 401 || response.status === 403) return window.location.reload();
      if (!response.ok) throw new Error(`Status ${response.status}`);
      setDownloads((await response.json() as { downloads: DownloadRow[] }).downloads);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    // The next request starts only after the answer to the last one.
    const poll = async () => {
      if (document.visibilityState === 'visible') await load();
      if (!stopped) timer = setTimeout(poll, refreshMilliseconds);
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [load]);
  return { downloads, failed, reload: load };
}

export function DownloadsView({ limits, status, failure }: {
  limits: DownloadLimits | null;
  status?: 'saved' | 'invalid';
  failure?: FormFailureCode;
}) {
  const language = useLanguage();
  const allTexts = useTexts();
  const texts = allTexts.adminContent.downloads;
  const { downloads, failed, reload } = useRunningDownloads();
  const [cancelling, setCancelling] = useState<DownloadRow | null>(null);
  const close = () => { setCancelling(null); void reload(); };

  return (
    <>
      {/* No count in the title: on the other tabs it would count something else. */}
      <div className="admin-head">
        <AdminHeader view="files" />
        <FilesTabs current="downloads" />
      </div>
      <section className="admin-section" aria-labelledby="running-downloads-title">
        <h2 id="running-downloads-title">{texts.running}</h2>
        {failed && <Notice kind="error">{texts.loadFailed}</Notice>}
        {downloads === null ? (
          !failed && <Skeleton />
        ) : downloads.length === 0 ? (
          <EmptyState compact>{texts.empty}</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table data-table-cards">
              <caption className="visually-hidden">{texts.running}</caption>
              <thead>
                <tr>
                  <th scope="col">{texts.file}</th><th scope="col">{texts.account}</th><th scope="col">{texts.progress}</th>
                  <th scope="col">{texts.speed}</th><th scope="col">{texts.duration}</th><th scope="col" className="data-actions">{texts.actions}</th>
                </tr>
              </thead>
              <tbody>
                {downloads.map((download) => (
                  <tr key={download.id}>
                    <th scope="row" className="upload-file">{download.fileName}</th>
                    <td data-label={texts.account}>{download.nickname}</td>
                    <td data-label={texts.progress} className="upload-state">
                      <progress className="upload-progress" aria-label={texts.progressOf(download.fileName)}
                        max={Math.max(download.totalBytes, 1)} value={download.sentBytes} />
                      <span className="upload-figure">
                        {allTexts.files.sentOfTotal(formatFileSize(language, download.sentBytes), formatFileSize(language, download.totalBytes))}
                      </span>
                    </td>
                    <td data-label={texts.speed} className="upload-figure">
                      {download.bytesPerSecond === null ? '–' : `${formatFileSize(language, Math.round(download.bytesPerSecond))}/s`}
                    </td>
                    <td data-label={texts.duration} className="upload-figure">{formatDuration(language, download.runningSeconds)}</td>
                    <td className="data-actions">
                      <RowMenu name={`${download.fileName} (${download.nickname})`}>
                        <li>
                          <button type="button" className="menu-danger"
                            aria-label={texts.cancelLabel(`${download.fileName} (${download.nickname})`)}
                            onClick={() => setCancelling(download)}>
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
      <LimitsForm limits={limits} status={status} failure={failure} />
      <Dialog open={cancelling !== null} title={texts.cancelTitle(cancelling?.fileName ?? '')}
        size="sm" onClose={close}>
        {cancelling && <CancelBody download={cancelling} onClose={close} onChanged={() => void reload()} />}
      </Dialog>
    </>
  );
}

function CancelBody({ download, onClose, onChanged }: { download: DownloadRow; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().adminContent.downloads;
  const common = useTexts().common;
  const { state, run } = useAction<unknown>(`/admin/api/downloads/${download.id}`, onChanged);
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
      <p>{texts.cancelQuestion(download.nickname)}</p>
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

const fieldKeys = ['bandwidthMb', 'maxPerAccount', 'freeBelowMb'] as const;

function LimitsForm({ limits, status, failure }: {
  limits: DownloadLimits | null;
  status?: 'saved' | 'invalid';
  failure?: FormFailureCode;
}) {
  const texts = useTexts().adminContent.downloads;
  const locked = !useFeatures().has('files');
  return (
    <section className="admin-section admin-form" id="download-limits" aria-labelledby="download-limits-title">
      <h2 id="download-limits-title">{texts.settings}</h2>
      {status === 'saved' && <Notice kind="success">{texts.saved}</Notice>}
      {status === 'invalid' && <Notice kind="error">{texts.invalid}</Notice>}
      <FormFailureNotice code={failure} />
      {limits === null ? (
        <Notice kind="error">{texts.settingsLoadFailed}</Notice>
      ) : (
        <form action="/admin/api/download-settings" method="post">
          {fieldKeys.map((key) => (
            <FormField key={key} id={`download-${key}`} name={key} label={texts.fields[key].label} help={texts.fields[key].help} type="number" step={1}
              min={downloadLimitRanges[key].min} max={downloadLimitRanges[key].max} defaultValue={limits[key]} required />
          ))}
          <div className="admin-form-actions"><Button variant="primary" type="submit" disabled={locked}>{texts.save}</Button></div>
        </form>
      )}
    </section>
  );
}
