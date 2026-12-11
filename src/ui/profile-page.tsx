import type { Profile } from '@/server/profiles';
import type { loadProfileTournaments } from '@/server/tournament-participation';
import { AppLink } from '@/ui/components/app-link';
import { Avatar } from '@/ui/components/avatar';
import { ButtonLink } from '@/ui/components/button';
import { Chips } from '@/ui/components/chip';
import { GroupChip } from '@/ui/components/group-chip';
import { EmptyState } from '@/ui/components/empty-state';
import { StatusDot } from '@/ui/components/status-dot';
import { ViewHeader } from '@/ui/components/view-header';
import { RetryButton } from '@/ui/home/retry-button';
import { ChatIcon, TrophyIcon } from '@/ui/icons';

// Who an account is. `own`: the signed-in account looks at itself and edits it in "Mein Konto".
// `tournaments` null: loading failed.
export function ProfilePage({ profile, own, canMessage, tournaments }: {
  profile: Profile;
  own: boolean;
  // The chat is switched on.
  canMessage: boolean;
  tournaments: Awaited<ReturnType<typeof loadProfileTournaments>> | null;
}) {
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
          ) : profile.active && canMessage && (
            <div className="profile-action">
              <ButtonLink variant="primary" href={`/chat/direct/${profile.id}`}><ChatIcon />Nachricht senden</ButtonLink>
            </div>
          )}
        </div>
      </section>
      {tournaments?.length !== 0 && (
        <section className="tournament-section" aria-labelledby="profile-tournaments">
          <h2 id="profile-tournaments">Turniere</h2>
          {tournaments === null ? (
            <EmptyState kind="error" compact action={<RetryButton />}>Die Turniere konnten nicht geladen werden.</EmptyState>
          ) : (
            <ul className="tournament-list">
              {tournaments.map((tournament) => (
                <li className="tournament-row" key={tournament.id}>
                  <span className="tournament-tile" aria-hidden="true"><TrophyIcon /></span>
                  <div className="tournament-row-text">
                    <h3><AppLink href={`/tournaments/${tournament.id}`}>{tournament.title}</AppLink></h3>
                    <p>{tournament.teamName ? `Team ${tournament.teamName} · ${tournament.date}` : tournament.date}</p>
                  </div>
                  <p className="tournament-row-state">
                    <StatusDot tone={tournament.status.tone}>{tournament.status.text}</StatusDot>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}
