import { AppLink } from './app-link';
import { Avatar } from './avatar';
import { useTexts } from '@/ui/i18n/language-provider';
import { DisclosureMenu } from './disclosure-menu';

// Only what the sidebar needs about the signed-in account.
export type HeaderUser = {
  id: string;
  nickname: string;
  fullName: string;
  initials: string;
  isAdmin: boolean;
  componentGallery: boolean;
};

// Sits at the bottom of the sidebar, so its list opens upwards (see skins/base/shell.css).
export function UserMenu({ user, current }: { user: HeaderUser; current?: boolean }) {
  const texts = useTexts().navigation;
  return (
    <DisclosureMenu
      className="user-menu"
      accessibleName={texts.userMenu(user.nickname)}
      current={current}
      label={(
        <>
          <Avatar id={user.id} size="sm">{user.initials}</Avatar>
          <span className="user-menu-text">
            <span className="user-menu-name">{user.nickname}</span>
            {user.fullName && <span className="user-menu-full-name">{user.fullName}</span>}
          </span>
        </>
      )}
    >
      <li><AppLink href="/account" aria-current={current ? 'page' : undefined}>{texts.myAccount}</AppLink></li>
      <li>
        <form action="/logout" method="post">
          <button type="submit">{texts.signOut}</button>
        </form>
      </li>
    </DisclosureMenu>
  );
}
