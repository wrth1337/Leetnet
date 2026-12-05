import type { ReactNode } from 'react';
import { avatarColorOf } from '@/domain/avatar-color';

// Initials (or an icon) in a round tile. With an account id the tile gets the account's stable colour;
// without one, e.g. for a chat room, it stays neutral. It is decoration: the name is next to it.
export function Avatar({ id, size = 'md', children }: { id?: string | number; size?: 'sm' | 'md' | 'lg'; children: ReactNode }) {
  const classes = ['avatar', size === 'sm' ? 'avatar-small' : size === 'lg' ? 'avatar-large' : undefined,
    id === undefined ? undefined : `avatar-color-${avatarColorOf(id)}`].filter(Boolean).join(' ');
  return <span className={classes} aria-hidden="true">{children}</span>;
}
