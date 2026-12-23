// What the bell and the toasts show of an entry alike.
import { textsFor } from '@/domain/i18n/texts';
import type { Language } from '@/domain/i18n/languages';
import type { NotificationEntry } from '@/domain/notifications';
import { Avatar } from '@/ui/components/avatar';
import { AnnouncementsIcon, TrophyIcon } from '@/ui/icons';

export function EntryPicture({ entry }: { entry: NotificationEntry }) {
  if (entry.kind === 'direct') return <Avatar id={entry.partner.id}>{entry.partner.initials}</Avatar>;
  if (entry.kind === 'mention') return <Avatar id={entry.sender.id}>{entry.sender.initials}</Avatar>;
  return (
    <span className="notification-tile" aria-hidden="true">
      {entry.kind === 'announcement' ? <AnnouncementsIcon /> : <TrophyIcon />}
    </span>
  );
}

export function previewText(language: Language, entry: NotificationEntry) {
  const texts = textsFor(language).notifications;
  if (entry.kind === 'invitation') return texts.previewInvitation(entry.tournamentTitle);
  if (entry.kind === 'result') return texts.previewResult(entry.tournamentTitle);
  return entry.kind === 'announcement' ? texts.previewAnnouncement(entry.preview) : entry.preview;
}
