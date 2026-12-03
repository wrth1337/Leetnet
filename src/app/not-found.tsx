import type { Metadata } from 'next';
import { StatusShell } from '@/app/status-shell';
import { notFoundTitle } from '@/app/status-titles';
import { StatusPage } from '@/ui/status-page';

export const metadata: Metadata = { title: notFoundTitle };

export default function NotFound() {
  return (
    <StatusShell>
      <StatusPage title="Seite nicht gefunden" kind="info"
        message="Unter dieser Adresse gibt es nichts. Vielleicht wurde der Inhalt gelöscht oder verschoben." />
    </StatusShell>
  );
}
