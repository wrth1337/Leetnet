'use client';

// The one reporter of this tab, shared by all conversations shown in it one after another.
import { createReadReporter } from '@/domain/read-reports';
import { postRead } from '@/ui/notifications/use-notifications';

export const readReporter = createReadReporter((reports) => postRead(
  reports.map(({ messageId }) => ({ kind: 'message' as const, messageId })), reports.at(-1)!.connection,
));

// The request has `keepalive`, so it finishes after the page is gone.
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => readReporter.flush());
