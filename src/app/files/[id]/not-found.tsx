import type { Metadata } from 'next';
import { currentTexts } from '@/app/language-http';
import { StatusShell } from '@/app/status-shell';
import { notFoundTitle } from '@/app/status-titles';
import { StatusPage } from '@/ui/status-page';

export const generateMetadata = async (): Promise<Metadata> => ({ title: await notFoundTitle() });

export default async function NotFound() {
  const { files } = await currentTexts();
  return (
    <StatusShell>
      <StatusPage title={files.notAvailable.title} kind="info" message={files.notAvailable.message} />
    </StatusShell>
  );
}
