import type { Metadata } from 'next';
import { currentTexts } from '@/app/language-http';
import { StatusShell } from '@/app/status-shell';
import { notFoundTitle } from '@/app/status-titles';
import { StatusPage } from '@/ui/status-page';

export const generateMetadata = async (): Promise<Metadata> => ({ title: await notFoundTitle() });

export default async function NotFound() {
  const { notFound } = (await currentTexts()).status;
  return (
    <StatusShell>
      <StatusPage title={notFound.title} kind="info" message={notFound.message} />
    </StatusShell>
  );
}
