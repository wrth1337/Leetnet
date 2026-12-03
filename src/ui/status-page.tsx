import type { ReactNode } from 'react';
import { Notice, type NoticeKind } from '@/ui/components/notice';

// "Not found", "no access" and server errors share this view. The way back to the start page is always there.
export function StatusPage({ title, kind, message, actions }: {
  title: string;
  kind: NoticeKind;
  message: string;
  actions?: ReactNode;
}) {
  return (
    <main className="status-page" id="start" tabIndex={-1}>
      <section className="panel status-panel" aria-labelledby="status-title">
        <div className="panel-content">
          <h1 id="status-title">{title}</h1>
          <Notice kind={kind}>{message}</Notice>
          <div className="status-actions">
            <a className="button button-primary" href="/">Zur Startseite</a>
            {actions}
          </div>
        </div>
      </section>
    </main>
  );
}
