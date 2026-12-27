'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { unreadTotal } from '@/domain/unread';
import { adminViews, galleryView, type AdminViewKey } from '@/ui/admin/admin-views';
import { useUnreadChats } from '@/ui/chat/unread-chats';
import { useTexts } from '@/ui/i18n/language-provider';
import { AnnouncementsIcon, ScheduleIcon, ChatIcon, ChevronDownIcon, FilesIcon, HomeIcon, MenuIcon, TrophyIcon } from '@/ui/icons';
import { NotificationBell } from '@/ui/notifications/notification-bell';
import { AppLink } from './app-link';
import { UnreadCount } from './unread-count';
import { useFeatures, usePart } from '@/ui/features';
import { UserMenu, type HeaderUser } from './user-menu';
import { logoAddress } from '@/domain/party-logo';
import { usePartyLogoVersion } from '@/ui/party-logo';
import { useSearchShortcut } from './shortcuts';

export type NavigationEntry = {
  id: string;
  title: string;
  children?: { id: string; title: string }[];
};

function SiteBrand({ name, fullLoad }: { name: string; fullLoad?: boolean }) {
  const Anchor = fullLoad ? 'a' : AppLink;
  const texts = useTexts().navigation;
  const logo = usePartyLogoVersion();
  return (
    <Anchor className="site-brand" href="/" aria-label={texts.homeLink(name)}>
      <span className="brand-mark" aria-hidden="true" data-logo={logo === null ? undefined : ''}>
        {logo === null ? Array.from(name.trim())[0]?.toUpperCase() : <img className="brand-logo" src={logoAddress(logo)} alt="" />}
      </span>
      <span className="brand-text">
        <span className="brand-name">{name}</span>
        <span className="brand-caption">{texts.caption}</span>
      </span>
    </Anchor>
  );
}

// Set at build time (next.config.mjs).
function AppVersion() {
  return <footer className="sidebar-footer">{useTexts().navigation.appVersion(process.env.NEXT_PUBLIC_APP_VERSION!)}</footer>;
}

// For the error page, which knows neither the account nor the pages.
export function BrandSidebar({ partyName }: { partyName: string }) {
  return (
    <div className="app-sidebar" data-bare>
      <div className="sidebar-head"><SiteBrand name={partyName} fullLoad /></div>
      <div className="sidebar-body"><AppVersion /></div>
    </div>
  );
}

// A page of the menu. One with subpages stays a link and gets a button that shows them below it.
function PageEntry({ entry, currentPageId }: { entry: NavigationEntry; currentPageId?: string }) {
  const holdsCurrent = entry.id === currentPageId || Boolean(entry.children?.some((child) => child.id === currentPageId));
  // Until someone uses the button, the entry is open exactly when it holds the current page.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? holdsCurrent;
  const listId = useId();
  const texts = useTexts().navigation;
  // The parent comes first among its own links already, so the list holds only the subpages.
  const subpages = entry.children?.filter((child) => child.id !== entry.id) ?? [];
  const pageLink = (page: { id: string; title: string }) => (
    <AppLink className="sidebar-link" href={`/pages/${page.id}`} aria-current={page.id === currentPageId ? 'page' : undefined}>{page.title}</AppLink>
  );
  return (
    <li>
      <div className="sidebar-page">
        {pageLink(entry)}
        {subpages.length > 0 && (
          <button
            type="button"
            className="sidebar-expand"
            aria-expanded={open}
            aria-controls={listId}
            aria-label={texts.subpagesOf(entry.title)}
            onClick={() => setChosen(!open)}
          >
            <ChevronDownIcon />
          </button>
        )}
      </div>
      {subpages.length > 0 && (
        <ul id={listId} className="sidebar-subpages" hidden={!open}>
          {subpages.map((child) => <li key={child.id}>{pageLink(child)}</li>)}
        </ul>
      )}
    </li>
  );
}

// Left of the content on wide screens. Below 800 px it is a bar with a menu button, and everything
// but the LAN name opens as a layer from the left (see skins/base/shell.css). Signed out there is
// nothing worth a menu: the bar shows the LAN name and the way to sign in.
export function AppSidebar({ partyName, user, entries, current, currentPageId, adminView }: {
  // null: it cannot be read right now.
  partyName: string | null;
  user: HeaderUser | null;
  entries: NavigationEntry[];
  current?: 'home' | 'chat' | 'files' | 'announcements' | 'schedule' | 'tournaments' | 'account';
  currentPageId?: string;
  adminView?: AdminViewKey;
}) {
  useSearchShortcut();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const bodyId = useId();
  const pagesHeadingId = useId();
  const pathname = usePathname();
  const unreadMessages = unreadTotal(useUnreadChats());
  const enabled = useFeatures();
  const notifies = usePart('notifications');
  const allTexts = useTexts();
  const texts = allTexts.navigation;
  const [openedAt, setOpenedAt] = useState(pathname);
  if (openedAt !== pathname) {
    setOpenedAt(pathname);
    setOpen(false);
  }

  // What the opening layer focuses instead of its first link; set together with `open`.
  const wanted = useRef<() => HTMLElement | null | undefined>(undefined);
  useEffect(() => {
    if (!open) return;
    (wanted.current?.() ?? body.current?.querySelector<HTMLElement>('a[href]'))?.focus();
    wanted.current = undefined;
  }, [open]);

  function close() {
    setOpen(false);
    toggle.current?.focus();
  }

  const mainEntries = [
    { key: 'home', href: '/', label: texts.home, Icon: HomeIcon },
    ...(user ? ([
      { key: 'chat', href: '/chat', label: texts.chat, Icon: ChatIcon },
      { key: 'files', href: '/files', label: texts.files, Icon: FilesIcon },
      { key: 'announcements', href: '/announcements', label: texts.announcements, Icon: AnnouncementsIcon },
      { key: 'schedule', href: '/schedule', label: texts.schedule, Icon: ScheduleIcon },
      { key: 'tournaments', href: '/tournaments', label: texts.tournaments, Icon: TrophyIcon },
    ] as const).filter(({ key }) => enabled.has(key)) : []),
  ];
  const views = user?.componentGallery ? [...adminViews, galleryView] : adminViews;

  return (
    <div
      className="app-sidebar"
      data-bare={user ? undefined : true}
      data-open={open || undefined}
      onKeyDown={(event) => {
        // A menu inside closes first and keeps the key to itself.
        if (event.key !== 'Escape' || !open) return;
        event.preventDefault();
        close();
      }}
      // Tabbing out of the open layer closes it.
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <div className="sidebar-head">
        {user && (
          <button
            ref={toggle}
            type="button"
            className="sidebar-toggle"
            aria-label={texts.menu}
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => setOpen(!open)}
          >
            <MenuIcon />
          </button>
        )}
        <SiteBrand name={partyName ?? allTexts.common.unavailablePartyName} />
        <div className="sidebar-actions">
          {user && notifies && <NotificationBell onOpen={() => setOpen(false)} />}
        </div>
      </div>
      {open && <div className="sidebar-backdrop" aria-hidden="true" onClick={close} />}
      <div
        ref={body}
        id={bodyId}
        className="sidebar-body"
        // Also for a link to the page that is already open.
        onClick={(event) => {
          if ((event.target as Element).closest('a[href]')) setOpen(false);
        }}
      >
        <div className="sidebar-scroll">
          <nav className="sidebar-navigation" aria-label={texts.mainNavigation}>
            <ul>
              {mainEntries.map(({ key, href, label, Icon }) => (
                <li key={key}>
                  <AppLink className="sidebar-link" href={href} aria-current={current === key ? 'page' : undefined}>
                    <Icon />
                    <span>{label}</span>
                    {key === 'chat' && <UnreadCount count={unreadMessages} tone="text" />}
                  </AppLink>
                </li>
              ))}
            </ul>
            {entries.length > 0 && (
              <>
                <p className="sidebar-heading" id={pagesHeadingId}>{texts.pages}</p>
                <ul aria-labelledby={pagesHeadingId}>
                  {entries.map((entry) => <PageEntry key={entry.id} entry={entry} currentPageId={currentPageId} />)}
                </ul>
              </>
            )}
          </nav>
          {user?.isAdmin && (
            <nav className="sidebar-navigation" aria-label={texts.administration}>
              <p className="sidebar-heading" aria-hidden="true">{texts.administration}</p>
              <ul>
                {views.map(({ key, href, Icon }) => (
                  <li key={key}>
                    <AppLink className="sidebar-link" href={href} aria-current={key === adminView ? 'page' : undefined}>
                      <Icon />
                      <span>{texts.admin[key]}</span>
                    </AppLink>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
        <div className="sidebar-user">
          {user ? (
            <UserMenu user={user} current={current === 'account'} reveal={(focus) => { wanted.current = focus; setOpen(true); }} />
          ) : <a className="sidebar-sign-in" href="/#login">{texts.signIn}</a>}
        </div>
        <AppVersion />
      </div>
    </div>
  );
}
