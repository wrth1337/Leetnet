import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { hasSwitchableGrants } from '@/domain/group-protection';
import { listManagedRooms } from '@/server/chat/rooms';
import { currentLanguage } from '@/app/language-http';
import { listManagedGroups } from '@/server/group-management';
import { RoomsView } from '@/ui/admin/rooms-view';

export const generateMetadata = () => adminMetadata((texts) => texts.navigation.admin['chat-rooms']);

export default async function Page() {
  await requireAdmin();
  const data = await Promise.all([listManagedRooms(await currentLanguage()), listManagedGroups(await currentLanguage())]).catch((error: unknown) => {
    console.error('Could not load the rooms for the admin view:', error);
    return null;
  });
  return (
    <AdminFrame current="chat-rooms" split>
      <RoomsView data={data && {
        rooms: data[0],
        // Only groups that can get a grant, and nothing about their members.
        groups: data[1].filter((group) => hasSwitchableGrants(group.role)).map(({ id, name, color }) => ({ id, name, color })),
      }} />
    </AdminFrame>
  );
}
