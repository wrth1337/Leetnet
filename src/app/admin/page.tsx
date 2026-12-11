import { redirect } from 'next/navigation';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';

export const generateMetadata = () => adminMetadata((texts) => texts.navigation.administration);

export default async function Page() {
  await requireAdmin();
  redirect('/admin/settings');
}
