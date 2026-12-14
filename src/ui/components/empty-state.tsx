import type { ReactNode } from 'react';
import { CheckIcon, ErrorIcon, InboxIcon, ForbiddenIcon } from '@/ui/icons';

const icons = { empty: InboxIcon, forbidden: ForbiddenIcon, error: ErrorIcon, done: CheckIcon } as const;

// Nothing to show: empty, no permission and failed loading look different; `done` says that everything is dealt
// with (the notification panel). Outside of compact ones the icon sits in a round tile. `title` goes in bold above the sentence.
// `compact` fits into a card or list.
export function EmptyState({ kind = 'empty', title, compact, role, className, action, children }: {
  kind?: keyof typeof icons;
  title?: string;
  compact?: boolean;
  role?: 'status' | 'alert';
  className?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const Icon = icons[kind];
  const classes = ['empty-state', `empty-state-${kind}`, compact ? 'empty-state-compact' : undefined, className].filter(Boolean).join(' ');
  return (
    <div className={classes} role={role ?? (kind === 'error' ? 'alert' : undefined)}>
      {compact && kind !== 'done' ? <Icon /> : <span className="empty-state-mark"><Icon /></span>}
      {title && <p className="empty-state-title">{title}</p>}
      <p>{children}</p>
      {action}
    </div>
  );
}
