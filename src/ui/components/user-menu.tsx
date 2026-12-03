import { DisclosureMenu } from './disclosure-menu';

// Only what the header needs about the signed-in account.
export type HeaderUser = {
  nickname: string;
  initials: string;
  isAdmin: boolean;
};

export function UserMenu({ user, current }: { user: HeaderUser; current?: 'account' | 'admin' }) {
  return (
    <DisclosureMenu
      className="user-menu"
      accessibleName={`Benutzermenü: ${user.nickname}`}
      current={current !== undefined}
      label={(
        <>
          <span className="avatar avatar-small" aria-hidden="true">{user.initials}</span>
          <span className="user-menu-name">{user.nickname}</span>
        </>
      )}
    >
      <li><a href="/account" aria-current={current === 'account' ? 'page' : undefined}>Mein Konto</a></li>
      {user.isAdmin && <li><a href="/admin" aria-current={current === 'admin' ? 'page' : undefined}>Verwaltung</a></li>}
      <li>
        <form action="/logout" method="post">
          <button type="submit">Abmelden</button>
        </form>
      </li>
    </DisclosureMenu>
  );
}
