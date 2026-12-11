import type { Metadata } from 'next';
import { currentTexts } from '@/app/language-http';
import { StatusShell } from '@/app/status-shell';
import { forbiddenTitle } from '@/app/status-titles';
import { StatusPage } from '@/ui/status-page';

export const generateMetadata = async (): Promise<Metadata> => ({ title: await forbiddenTitle() });

export default async function Forbidden() {
  const { forbidden } = (await currentTexts()).status;
  return (
    <StatusShell>
      <StatusPage title={forbidden.title} kind="error" message={forbidden.message} />
    </StatusShell>
  );
}
