import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { listParticipants } from '@/server/participants';
import { ParticipantsView } from '@/ui/admin/participants-view';

export const generateMetadata = () => adminMetadata('Teilnehmer');

export default async function Page() {
  const account = await requireAdmin();
  const participants = await listParticipants().catch((error: unknown) => {
    console.error('Could not load the participants for the admin view:', error);
    return null;
  });
  return (
    <AdminFrame current="participants">
      <ParticipantsView currentAccountId={account.id} participants={participants} />
    </AdminFrame>
  );
}
