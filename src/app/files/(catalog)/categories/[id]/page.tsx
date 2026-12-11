import { featureOffMetadata } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { notFoundTitle } from '@/app/status-titles';
import { listVisibleCategories } from '@/server/files/catalog';
import { CategoryContent } from '@/ui/files/category-content';

type Props = { params: Promise<{ id: string }> };

// Only a category the account sees is found; an unknown one looks the same as a hidden one.
async function findCategory(account: Parameters<typeof listVisibleCategories>[0], { params }: Props) {
  const { id } = await params;
  return (await listVisibleCategories(account)).find((category) => category.id === id);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  if (!await isFeatureEnabled('files')) return featureOffMetadata();
  const account = await currentAccount();
  if (!account) return {};
  return { title: (await findCategory(account, props))?.name ?? await notFoundTitle() };
}

export default async function Page(props: Props) {
  // The layout shows that the area is switched off.
  if (!await isFeatureEnabled('files')) return null;
  const account = await requireAccount();
  const category = await findCategory(account, props);
  if (!category) notFound();
  return <CategoryContent key={category.id} id={category.id} />;
}
