import type { Profile } from '@/server/profiles';
import { Avatar } from '@/ui/components/avatar';
import { ButtonLink } from '@/ui/components/button';
import { Chips } from '@/ui/components/chip';
import { GroupChip } from '@/ui/components/group-chip';
import { StatusDot } from '@/ui/components/status-dot';
import { ViewHeader } from '@/ui/components/view-header';
import { ChatIcon } from '@/ui/icons';

// Who an account is. `own`: the signed-in account looks at itself and edits it in "Mein Konto".
export function ProfilePage({ profile, own }: { profile: Profile; own: boolean }) {
  return (
    <main className="view" id="start" tabIndex={-1}>
      <ViewHeader title="Profil" />
      <section className="card profile-card" aria-labelledby="profile-card-title">
        <Avatar id={profile.id} size="lg">{profile.initials}</Avatar>
        <div className="profile-card-body">
          <div className="profile-title">
            <h2 id="profile-card-title" className="profile-name">{profile.nickname}</h2>
            {!profile.active && <StatusDot>Deaktiviert</StatusDot>}
          </div>
          <p className="profile-fullname">{profile.fullName}</p>
          {profile.seat === null ? <p className="card-hint">Kein Platz eingetragen.</p> : <p>Platz {profile.seat}</p>}
          {profile.groups.length > 0 ? (
            <Chips label="Gruppen">
              {profile.groups.map((group) => <GroupChip key={group.name} color={group.color}>{group.name}</GroupChip>)}
            </Chips>
          ) : (
            <p className="card-hint">In keiner Gruppe.</p>
          )}
          {own ? (
            <div className="profile-action"><ButtonLink href="/account">Zu „Mein Konto“</ButtonLink></div>
          ) : profile.active && (
            <div className="profile-action">
              <ButtonLink variant="primary" href={`/chat/direct/${profile.id}`}><ChatIcon />Nachricht senden</ButtonLink>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
