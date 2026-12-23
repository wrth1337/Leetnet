export const notifications = {
  title: 'Benachrichtigungen',
  // The label of the bell when something is new.
  titleNew: (count: number) => `Benachrichtigungen, ${count} neu`,
  readAll: 'Alle als gelesen',
  readFailed: 'Die Benachrichtigungen konnten nicht als gelesen markiert werden. Versuche es erneut.',
  loadFailed: 'Benachrichtigungen konnten nicht geladen werden.',
  retry: 'Erneut versuchen',
  allRead: 'Alles gelesen',
  allReadHint: 'Neue Direktnachrichten, Erwähnungen, Ankündigungen und Einladungen erscheinen hier.',
  fresh: 'Neu',
  earlier: 'Früher',
  unreadMark: ', ungelesen',
  announcement: (title: string) => `Ankündigung: ${title}`,
  newMessages: (count: string) => `${count} neue Nachrichten`,
  newMessageFrom: (nickname: string) => `Neue Nachricht von ${nickname}`,
  // "LKoch lädt dich ins Team Null Pointer ein"
  mentions: (count: string, room: string) => `${count} Erwähnungen in ${room}`,
  mentionedBy: (nickname: string, room: string) => `${nickname} hat dich in ${room} erwähnt`,
  invitation: (inviter: string, teamName: string) => `${inviter} lädt dich ins Team ${teamName} ein`,
  // "Ergebnis bestätigen: Null Pointer 13 : 7 Byte Club", with a score that does not break apart.
  result: (home: string, homeScore: number, awayScore: number, away: string) =>
    `Ergebnis bestätigen: ${home} ${homeScore}\u00a0:\u00a0${awayScore} ${away}`,
  previewInvitation: (tournament: string) => `Einladung · ${tournament}`,
  previewResult: (tournament: string) => `Ergebnis · ${tournament}`,
  previewAnnouncement: (preview: string) => `Ankündigung · ${preview}`,
  toast: {
    now: 'jetzt',
    close: 'Hinweis schließen',
    open: 'Öffnen',
    later: 'Später',
  },
};
