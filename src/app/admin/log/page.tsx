import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata } from '@/app/admin/require-admin';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { isAdmin } from '@/domain/permissions';
import { LogView } from '@/ui/admin/log-view';

export async function generateMetadata(): Promise<Metadata> {
  return isAdmin(await currentAccount()) ? adminMetadata((texts) => texts.navigation.admin.log) : {};
}

export default async function Page() {
  // Everybody else gets "not found", not "forbidden".
  if (!isAdmin(await requireAccount())) notFound();
  return (
    <AdminFrame current="log">
      <LogView />
    </AdminFrame>
  );
}
