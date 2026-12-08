import type { Metadata } from 'next';
import { StatusShell } from '@/app/status-shell';
import { notFoundTitle } from '@/app/status-titles';
import { StatusPage } from '@/ui/status-page';

export const metadata: Metadata = { title: notFoundTitle };

export default function NotFound() {
  return (
    <StatusShell>
      <StatusPage title="Datei nicht verfügbar" kind="info" message="Diese Datei gibt es nicht oder du hast keinen Zugriff." />
    </StatusShell>
  );
}
