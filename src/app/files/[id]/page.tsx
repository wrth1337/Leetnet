// A file's permanent address. The server entry (src/server/main.ts) sends the download before Next.js is
// asked, so this page only answers when there is nothing to send: sign in first, or the status page.
import { FeatureOffPage } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
import { notFound } from 'next/navigation';
import { requireAccount } from '@/app/auth-http';
import { findDownload } from '@/server/files/download';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!await isFeatureEnabled('files')) return <FeatureOffPage />;
  const account = await requireAccount();
  // A broken database shows the error page instead of "no access".
  await findDownload(account, (await params).id);
  notFound();
}
