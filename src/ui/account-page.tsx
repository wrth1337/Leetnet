import { initialsOf } from '@/domain/initials';
import type { GroupColor } from '@/domain/group-colors';
import type { SkinId } from '@/domain/skins';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { Chips } from '@/ui/components/chip';
import { GroupChip } from '@/ui/components/group-chip';
import { AppearanceCard, NotificationCard, ProfileCard, SecurityCard } from '@/ui/account-settings';
import { CopyButton } from '@/ui/components/copy-button';
import { Button, ButtonLink } from '@/ui/components/button';
import { Notice } from '@/ui/components/notice';
import { Card } from '@/ui/components/card';
import { ViewHeader } from '@/ui/components/view-header';

export function AccountPage({ accountId, nickname, nicknameLocked, seat, skin, notificationSound, firstName, lastName, groups, isAdmin, logoutFailed }: {
  accountId: string;
  nickname: string;
  nicknameLocked: boolean;
  seat: string | null;
  skin: SkinId;
  notificationSound: boolean;
  firstName: string;
  lastName: string;
  groups: { name: string; color: GroupColor }[];
  isAdmin: boolean;
  logoutFailed: boolean;
}) {
  return (
    <main className="view" id="start" tabIndex={-1}>
      <ViewHeader title="Mein Konto" />
      <section className="card profile-card" aria-labelledby="profile-card-title">
        <Avatar id={accountId} size="lg">{initialsOf(firstName, lastName, nickname)}</Avatar>
        <div className="profile-card-body">
          <div className="profile-title">
            <h2 id="profile-card-title" className="profile-name">{nickname}</h2>
            {isAdmin && <Badge>Admin</Badge>}
          </div>
          <p className="profile-fullname">{`${firstName} ${lastName}`}</p>
          <p className="profile-id">
            <span>Konto-ID</span> <code id="account-id">{accountId}</code>
            <CopyButton text={accountId} label="Konto-ID kopieren" />
          </p>
          {groups.length ? (
            <Chips label="Gruppen">
              {groups.map(({ name, color }, index) => <GroupChip key={index} color={color}>{name}</GroupChip>)}
            </Chips>
          ) : (
            <p className="card-hint">Du gehörst derzeit keiner Gruppe an.</p>
          )}
          {isAdmin && <ButtonLink href="/admin">Zur Verwaltung</ButtonLink>}
        </div>
      </section>
      <div className="account-grid">
        <div className="account-column">
          <ProfileCard nickname={nickname} nicknameLocked={nicknameLocked} seat={seat} />
          <AppearanceCard skin={skin} />
          <NotificationCard sound={notificationSound} />
        </div>
        <div className="account-column">
          <SecurityCard />
          <Card titleId="session-title" title="Sitzung">
            {logoutFailed && <Notice kind="error" className="card-message">Die Abmeldung ist fehlgeschlagen. Versuche es erneut.</Notice>}
            <form action="/logout" method="post">
              <Button type="submit">Abmelden</Button>
            </form>
          </Card>
        </div>
      </div>
    </main>
  );
}
