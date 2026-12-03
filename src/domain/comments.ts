import { canEditAnnouncement } from './announcements';
import { characterCount, cleanText } from './text';

export const maximumCommentLength = 1000;

export function normalizeComment(input: unknown): string | null {
  if (typeof input !== 'string' || input.includes('\0')) return null;
  const text = cleanText(input);
  const length = characterCount(text);
  return length >= 1 && length <= maximumCommentLength ? text : null;
}

// Withdrawn announcements keep their comments but take no new ones.
export function acceptsComments(announcement: { withdrawn: boolean }): boolean {
  return !announcement.withdrawn;
}

type Actor = NonNullable<Parameters<typeof canEditAnnouncement>[0]> & { id: number | string };

// Everyone deletes their own comment; whoever may manage announcements (admins included) deletes any.
export function canDeleteComment(account: Actor | null | undefined, comment: { authorId: number | string }): boolean {
  if (!account) return false;
  return String(account.id) === String(comment.authorId) || canEditAnnouncement(account);
}
