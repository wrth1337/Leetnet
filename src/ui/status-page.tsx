'use client';

import type { ReactNode } from 'react';
import { Notice, type NoticeKind } from '@/ui/components/notice';
import { ButtonLink } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { useTexts } from '@/ui/i18n/language-provider';

// "Not found", "no access" and server errors share this view. The way back to the start page is always there.
export function StatusPage({ title, kind, message, actions, fullLoad }: {
  title: string;
  kind: NoticeKind;
  message: string;
  actions?: ReactNode;
  // The error page leaves by loading anew; changing the page in place would keep the error.
  fullLoad?: boolean;
}) {
  const texts = useTexts().status;
  return (
    <main className="view" id="start" tabIndex={-1}>
      <Card level={1} title={title} titleId="status-title">
        <Notice kind={kind}>{message}</Notice>
        <div className="status-actions">
          <ButtonLink variant="primary" href="/" fullLoad={fullLoad}>{texts.backHome}</ButtonLink>
          {actions}
        </div>
      </Card>
    </main>
  );
}
