import type { Metadata } from 'next';
import { requireAccount } from '@/app/auth-http';
import { FirstCategory } from '@/ui/files/category-content';

export const metadata: Metadata = { title: 'Dateien' };

export default async function Page() {
  // A layout does not guard its pages on its own: every page checks the session itself.
  await requireAccount();
  return <FirstCategory />;
}
