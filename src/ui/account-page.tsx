import { initialsOf } from '@/domain/initials';
import type { SkinId } from '@/domain/skins';
import { AccountCard, AppearanceCard, ProfileCard, SecurityCard } from '@/ui/account-settings';
import { CopyButton } from '@/ui/components/copy-button';
import { Button } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';

export function AccountPage({ accountId, nickname, nicknameLocked, skin, firstName, lastName, groups, isAdmin, logoutFailed }: {
  accountId: string;
  nickname: string;
  nicknameLocked: boolean;
  skin: SkinId;
  firstName: string;
  lastName: string;
  groups: string[];
  isAdmin: boolean;
  logoutFailed: boolean;
}) {
  return (
    <main className="account-page" id="start" tabIndex={-1}>
      <h1>Mein Konto</h1>
      <section className="panel profile-card" aria-labelledby="profile-card-title">
        <div className="panel-content profile-card-content">
          <span className="avatar" aria-hidden="true">{initialsOf(firstName, lastName, nickname)}</span>
          <div className="profile-card-body">
            <div className="profile-title">
              <h2 id="profile-card-title" className="profile-name">{nickname}</h2>
              {isAdmin && <span className="badge">Admin</span>}
            </div>
            <p className="profile-fullname">{`${firstName} ${lastName}`}</p>
            <p className="profile-id">
              <span>Konto-ID</span> <code id="account-id">{accountId}</code>
              <CopyButton text={accountId} label="Konto-ID kopieren" />
            </p>
            {groups.length ? (
              <ul className="chips" aria-label="Gruppen">
                {groups.map((name, index) => <li key={index} className="chip">{name}</li>)}
              </ul>
            ) : (
              <p className="card-hint">Du gehörst derzeit keiner Gruppe an.</p>
            )}
            {isAdmin && <a className="button" href="/admin">Zur Verwaltung</a>}
          </div>
        </div>
      </section>
      <div className="account-grid">
        <div className="account-column">
          <ProfileCard nickname={nickname} nicknameLocked={nicknameLocked} />
          <AppearanceCard skin={skin} />
        </div>
        <div className="account-column">
          <SecurityCard />
          <AccountCard id="session" title="Sitzung">
            {logoutFailed && <Notice kind="error" className="card-message">Die Abmeldung ist fehlgeschlagen. Versuche es erneut.</Notice>}
            <form action="/logout" method="post">
              <Button type="submit">Abmelden</Button>
            </form>
          </AccountCard>
        </div>
      </div>
    </main>
  );
}
