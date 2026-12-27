'use client';

import { useRef, useState } from 'react';
import { certificateHelpPath } from '@/domain/https';
import { screenPath } from '@/domain/screen';
import { useFeatures } from '@/ui/features';
import { useAfterLanguageSwitch } from '@/ui/i18n/switch-language';
import { AppLink } from './app-link';
import { Avatar } from './avatar';
import { useTexts } from '@/ui/i18n/language-provider';
import { DisclosureMenu } from './disclosure-menu';
import { LanguageMenuEntry } from './language-menu';
import { SkinMenuEntry } from './skin-menu-entry';

// Only what the sidebar needs about the signed-in account.
export type HeaderUser = {
  id: string;
  nickname: string;
  fullName: string;
  initials: string;
  isAdmin: boolean;
  componentGallery: boolean;
  // Holds the right for the projector view.
  screen: boolean;
  // Leetnet speaks HTTPS with its own certificate, which has a help page.
  certificateHelp: boolean;
};

// Sits at the bottom of the sidebar, so its list opens upwards (see skins/base/shell.css).
// `reveal` makes the menu visible again where it sits behind the sidebar's menu button and focuses what it is given.
export function UserMenu({ user, current, reveal }: {
  user: HeaderUser; current?: boolean; reveal?: (focus: () => HTMLElement | null | undefined) => void;
}) {
  const texts = useTexts().navigation;
  const screenTitle = useTexts().screen.title;
  const features = useFeatures();
  // Only one of the two choices is open at a time.
  const [shown, setShown] = useState<'skin' | 'language' | null>(null);
  const toggle = (choice: 'skin' | 'language') => setShown(shown === choice ? null : choice);
  const container = useRef<HTMLDivElement>(null);

  // The language was chosen here: the focus goes back to the menu after the page has loaded anew.
  useAfterLanguageSwitch('menu', () => {
    const button = () => container.current?.querySelector<HTMLElement>('.disclosure-button');
    // Hidden elements cannot take the focus.
    if (button()?.checkVisibility()) return button()?.focus();
    reveal?.(button);
  });

  return (
    <div ref={container} className="user-menu-anchor">
      <DisclosureMenu
        onOpen={() => setShown(null)}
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
        {user.screen && features.has('screen') && <li><AppLink href={screenPath}>{screenTitle}</AppLink></li>}
        {user.certificateHelp && <li><AppLink href={certificateHelpPath}>{texts.certificate}</AppLink></li>}
        <SkinMenuEntry open={shown === 'skin'} onToggle={() => toggle('skin')} />
        <LanguageMenuEntry open={shown === 'language'} onToggle={() => toggle('language')} />
        <li>
          <form action="/logout" method="post">
            <button type="submit">{texts.signOut}</button>
          </form>
        </li>
      </DisclosureMenu>
    </div>
  );
}
