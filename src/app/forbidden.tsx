import type { Metadata } from 'next';
import { StatusShell } from '@/app/status-shell';
import { forbiddenTitle } from '@/app/status-titles';
import { StatusPage } from '@/ui/status-page';

export const metadata: Metadata = { title: forbiddenTitle };

export default function Forbidden() {
  return (
    <StatusShell>
      <StatusPage title="Kein Zugriff" kind="error"
        message="Du hast keinen Zugriff auf diese Seite. Wenn du ihn brauchst, wende dich an die Orga." />
    </StatusShell>
  );
}
