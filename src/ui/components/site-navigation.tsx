'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { DisclosureMenu } from './disclosure-menu';

export type NavigationEntry = {
  id: string;
  title: string;
  children?: { id: string; title: string }[];
};

// Below 800 px the list sits behind the menu button (see skins/base/shell.css).
// The chat entry is for signed-in accounts only. With nothing but "Startseite", which the LAN name
// links to as well, there is no menu button and narrow screens drop the navigation.
export function SiteNavigation({ entries, current, showChat, currentPageId }: {
  entries: NavigationEntry[];
  current?: 'home' | 'chat';
  showChat: boolean;
  currentPageId?: string;
}) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const bare = !showChat && entries.length === 0;
  const pageLink = (page: { id: string; title: string }) => (
    <Link href={`/pages/${page.id}`} aria-current={page.id === currentPageId ? 'page' : undefined}>{page.title}</Link>
  );

  return (
    <nav
      className={bare ? 'site-navigation site-navigation-bare' : 'site-navigation'}
      aria-label="Hauptnavigation"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        setOpen(false);
        toggle.current?.focus();
      }}
    >
      {!bare && (
        <button
          ref={toggle}
          type="button"
          className="navigation-toggle"
          aria-expanded={open}
          aria-controls="site-navigation-list"
          onClick={() => setOpen(!open)}
        >
          Menü
        </button>
      )}
      <ul id="site-navigation-list" className="site-navigation-list" data-open={open || undefined}>
        <li><Link href="/" aria-current={current === 'home' ? 'page' : undefined}>Startseite</Link></li>
        {showChat && <li><Link href="/chat" aria-current={current === 'chat' ? 'page' : undefined}>Chat</Link></li>}
        {entries.map((entry) => (
          <li key={entry.id}>
            {entry.children?.length ? (
              <DisclosureMenu label={entry.title} current={entry.children.some((child) => child.id === currentPageId)}>
                {entry.children.map((child) => <li key={child.id}>{pageLink(child)}</li>)}
              </DisclosureMenu>
            ) : pageLink(entry)}
          </li>
        ))}
      </ul>
    </nav>
  );
}
