import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { currentTexts } from '@/app/language-http';
import { parseFormFailure } from '@/domain/form-failure';
import { listScreenPageOptions, readScreenSetup } from '@/server/screen-settings';
import { ScreenSettingsView } from '@/ui/admin/screen-settings';

export const generateMetadata = () => adminMetadata((texts) => texts.navigation.admin.screen);

export default async function Page({ searchParams }: { searchParams: Promise<{ screen?: string | string[]; error?: string | string[] }> }) {
  await requireAdmin();
  const projector = Promise.all([readScreenSetup(), listScreenPageOptions()]).then(([settings, options]) => ({ settings, pages: options }), (cause: unknown) => {
    console.error('Could not load the settings of the projector view:', cause);
    return null;
  });
  const [{ screen, error }, setup] = await Promise.all([searchParams, projector]);
  return (
    <AdminFrame current="screen">
      <ScreenSettingsView texts={(await currentTexts()).admin.screen} setup={setup}
        status={screen === 'saved' || screen === 'invalid' ? screen : undefined} failure={parseFormFailure(error)} />
    </AdminFrame>
  );
}
