// What the addresses of a switched-off area show. Every page of such an area asks first:
// `if (!await isFeatureEnabled('…')) return <FeatureOffPage />;`
import type { Metadata } from 'next';
import { requireAccount } from '@/app/auth-http';
import { currentTexts } from '@/app/language-http';
import { StatusShell } from '@/app/status-shell';
import { StatusPage } from '@/ui/status-page';

export const featureOffMetadata = async (): Promise<Metadata> => ({ title: (await currentTexts()).features.offTitle });

export async function FeatureOffPage() {
  await requireAccount();
  const texts = (await currentTexts()).features;
  return (
    <StatusShell>
      <StatusPage title={texts.offTitle} kind="info" message={texts.offStatus} />
    </StatusShell>
  );
}
