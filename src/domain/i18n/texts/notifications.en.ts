import type { notifications as source } from './notifications.de';

export const notifications: typeof source = {
  title: 'Notifications',
  titleNew: (count) => `Notifications, ${count} new`,
  readAll: 'Mark all as read',
  readFailed: 'The notifications could not be marked as read. Try again.',
  loadFailed: 'Notifications could not be loaded.',
  retry: 'Try again',
  allRead: 'All caught up',
  allReadHint: 'New direct messages, announcements and invitations appear here.',
  fresh: 'New',
  earlier: 'Earlier',
  unreadMark: ', unread',
  announcement: (title) => `Announcement: ${title}`,
  newMessages: (count) => `${count} new messages`,
  newMessageFrom: (nickname) => `New message from ${nickname}`,
  invitation: (inviter, teamName) => `${inviter} invites you to team ${teamName}`,
  result: (home, homeScore, awayScore, away) => `Confirm result: ${home} ${homeScore}\u00a0:\u00a0${awayScore} ${away}`,
  previewInvitation: (tournament) => `Invitation · ${tournament}`,
  previewResult: (tournament) => `Result · ${tournament}`,
  previewAnnouncement: (preview) => `Announcement · ${preview}`,
  toast: {
    now: 'now',
    close: 'Close notice',
    open: 'Open',
    later: 'Later',
  },
};
