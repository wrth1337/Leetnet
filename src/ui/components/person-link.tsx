import type { ReactNode } from 'react';
import { AppLink } from './app-link';

// Wherever a person is named: their nickname, with or without the avatar, leads to their profile.
// `avatarOnly`: an avatar apart from the name leads there too, but keyboard and screen reader get the name's link only.
export function PersonLink({ id, avatarOnly, children }: { id: string; avatarOnly?: boolean; children: ReactNode }) {
  return (
    <AppLink className={avatarOnly ? 'person-link person-link-avatar' : 'person-link'} href={`/people/${id}`}
      tabIndex={avatarOnly ? -1 : undefined} aria-hidden={avatarOnly || undefined}>
      {children}
    </AppLink>
  );
}
