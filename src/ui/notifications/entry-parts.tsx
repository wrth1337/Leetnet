// What the bell and the toasts show of an entry alike.
import type { NotificationEntry } from '@/domain/notifications';
import { Avatar } from '@/ui/components/avatar';
import { AnnouncementsIcon } from '@/ui/icons';

export function EntryPicture({ entry }: { entry: NotificationEntry }) {
  return entry.kind === 'direct'
    ? <Avatar id={entry.partner.id}>{entry.partner.initials}</Avatar>
    : <span className="notification-tile" aria-hidden="true"><AnnouncementsIcon /></span>;
}

export const previewText = (entry: NotificationEntry) =>
  entry.kind === 'announcement' ? `Ankündigung · ${entry.preview}` : entry.preview;
