import { notFound } from 'next/navigation';
import { AdminFrame } from '@/app/admin/admin-frame';
import { componentGalleryEnabled } from '@/app/admin/component-gallery';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { ComponentGallery } from '@/ui/gallery/component-gallery';
import { AdminHeader } from '@/ui/admin/admin-header';

export const generateMetadata = () => adminMetadata((texts) => texts.navigation.admin.components);

export default async function Page() {
  await requireAdmin();
  if (!componentGalleryEnabled()) notFound();
  return (
    <AdminFrame current="components">
      <AdminHeader view="components" />
      <ComponentGallery />
    </AdminFrame>
  );
}
