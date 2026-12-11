import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { requireAccount } from '@/app/auth-http';
import { notFoundTitle } from '@/app/status-titles';
import { resolveLegacyPostAddress } from '@/server/legacy-posts';

// Only ever shown when the id is unknown; a known one redirects.
export const generateMetadata = async (): Promise<Metadata> => ({ title: await notFoundTitle() });

// Pages and announcements used to share /posts/<id>. Old links and bookmarks lead permanently to the new address.
// Signing in comes first, so the address does not reveal to visitors which kind an id belongs to.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const account = await requireAccount();
  const target = await resolveLegacyPostAddress(account, (await params).id);
  if (!target) notFound();
  permanentRedirect(target);
}
