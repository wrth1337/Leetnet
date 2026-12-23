import type { ReactNode } from 'react';
import { avatarColorOf } from '@/domain/avatar-color';
import { OnlineDot } from '@/ui/realtime/presence';

// Initials (or an icon) in a round tile. With an account id the tile gets the account's stable colour;
// without one, e.g. for a chat room, it stays neutral. It is decoration: the name is next to it.
// With `presence` a green dot shows while the account is online, named "Online" for screen readers.
export function Avatar({ id, size = 'md', presence, children }: { id?: string | number; size?: 'sm' | 'md' | 'lg'; presence?: boolean; children: ReactNode }) {
  const classes = ['avatar', size === 'sm' ? 'avatar-small' : size === 'lg' ? 'avatar-large' : undefined,
    id === undefined ? undefined : `avatar-color-${avatarColorOf(id)}`].filter(Boolean).join(' ');
  if (presence && id !== undefined) {
    return <span className={classes}><span aria-hidden="true">{children}</span><OnlineDot accountId={id} /></span>;
  }
  return <span className={classes} aria-hidden="true">{children}</span>;
}
