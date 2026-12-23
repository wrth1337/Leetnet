'use client';

import { initialsOf } from '@/domain/initials';
import type { GroupColor } from '@/domain/group-colors';
import type { SkinId } from '@/domain/skins';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { Chips } from '@/ui/components/chip';
import { GroupChip } from '@/ui/components/group-chip';
import { AppearanceCard, NotificationCard, OnlineStatusCard, ProfileCard, SecurityCard } from '@/ui/account-settings';
import { CopyButton } from '@/ui/components/copy-button';
import { Button, ButtonLink } from '@/ui/components/button';
import { Notice } from '@/ui/components/notice';
import { Card } from '@/ui/components/card';
import { ViewHeader } from '@/ui/components/view-header';
import { useTexts } from '@/ui/i18n/language-provider';

export function AccountPage({ accountId, nickname, nicknameLocked, seat, skin, notificationSound, firstName, lastName, groups, isAdmin, logoutFailed, notifies, showOnlineStatus }: {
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
  // Without anything that notifies there is nothing to set.
  notifies: boolean;
  // Null while the area is switched off: nothing to set then.
  showOnlineStatus: boolean | null;
}) {
  const texts = useTexts().account;
  return (
    <main className="view" id="start" tabIndex={-1}>
      <ViewHeader title={texts.title} />
      <section className="card profile-card" aria-labelledby="profile-card-title">
        <Avatar id={accountId} size="lg">{initialsOf(firstName, lastName, nickname)}</Avatar>
        <div className="profile-card-body">
          <div className="profile-title">
            <h2 id="profile-card-title" className="profile-name">{nickname}</h2>
            {isAdmin && <Badge>{texts.admin}</Badge>}
          </div>
          <p className="profile-fullname">{`${firstName} ${lastName}`}</p>
          <p className="profile-id">
            <span>{texts.accountId}</span> <code id="account-id">{accountId}</code>
            <CopyButton text={accountId} label={texts.copyAccountId} />
          </p>
          {groups.length ? (
            <Chips label={texts.groups}>
              {groups.map(({ name, color }, index) => <GroupChip key={index} color={color}>{name}</GroupChip>)}
            </Chips>
          ) : (
            <p className="card-hint">{texts.noGroups}</p>
          )}
          {isAdmin && <ButtonLink href="/admin">{texts.toAdministration}</ButtonLink>}
        </div>
      </section>
      <div className="account-grid">
        <div className="account-column">
          <ProfileCard nickname={nickname} nicknameLocked={nicknameLocked} seat={seat} />
          <AppearanceCard skin={skin} />
          {notifies && <NotificationCard sound={notificationSound} />}
          {showOnlineStatus !== null && <OnlineStatusCard show={showOnlineStatus} />}
        </div>
        <div className="account-column">
          <SecurityCard />
          <Card titleId="session-title" title={texts.session.title}>
            {logoutFailed && <Notice kind="error" className="card-message">{texts.session.signOutFailed}</Notice>}
            <form action="/logout" method="post">
              <Button type="submit">{texts.session.signOut}</Button>
            </form>
          </Card>
        </div>
      </div>
    </main>
  );
}
