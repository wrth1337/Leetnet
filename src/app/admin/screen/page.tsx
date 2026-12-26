import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { listScreenPageOptions, readScreenSetup } from '@/server/screen-settings';
import { ScreenSettingsView } from '@/ui/admin/screen-settings';

export const generateMetadata = () => adminMetadata((texts) => texts.navigation.admin.screen);

export default async function Page() {
  await requireAdmin();
  const projector = Promise.all([readScreenSetup(), listScreenPageOptions()]).then(([settings, options]) => ({ settings, pages: options }), (cause: unknown) => {
    console.error('Could not load the settings of the projector view:', cause);
    return null;
  });
  const setup = await projector;
  return (
    <AdminFrame current="screen">
      <ScreenSettingsView setup={setup} />
    </AdminFrame>
  );
}
