import { isFeatureEnabled } from '@/server/features';
import type { Metadata } from 'next';
import { requireAccount } from '@/app/auth-http';
import { currentTexts } from '@/app/language-http';
import { FirstCategory } from '@/ui/files/category-content';

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await currentTexts()).files.title });

export default async function Page() {
  // The layout shows that the area is switched off.
  if (!await isFeatureEnabled('files')) return null;
  // A layout does not guard its pages on its own: every page checks the session itself.
  await requireAccount();
  return <FirstCategory />;
}
