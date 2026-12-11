import type { features as source } from './features.de';

export const features: typeof source = {
  heading: 'Features',
  hint: 'Features that are switched off disappear for everyone. Their data is kept.',
  offTitle: 'This feature is switched off',
  offMessage: 'This feature is switched off.',
  offStatus: 'The organizers have switched this area off. If you need it, ask them.',
  adminHint: (name) => `This feature is switched off: “${name}” is invisible to everyone and changes are locked.`,
  switchOn: 'Switch it on under “Settings”',
  switchFailed: 'The feature could not be switched.',
  switchFailedRetry: 'The feature could not be switched. Try again.',
  switchOffTitle: (name) => `Switch off ${name}?`,
  switchOffBody: (name) => `“${name}” disappears for everyone right away. The data is kept and is back after switching it on.`,
  alsoDisappear: 'These disappear as well:',
  filesWarning: 'Downloads in progress are canceled and unfinished uploads are discarded.',
  switchOff: 'Switch off',
  noAdminAccess: 'You do not have access to the administration.',
  unknown: 'There is no such feature.',
  chooseState: 'Choose whether the feature is to be switched on or off.',
  items: {
    chat: { name: 'Chat', description: 'Chat rooms and direct messages.' },
    files: { name: 'File storage', description: 'Upload, organize and download files.' },
    announcements: { name: 'Announcements', description: 'News from the organizers with comments.' },
    schedule: { name: 'Schedule', description: 'The timetable of the LAN party.' },
    tournaments: { name: 'Tournaments', description: 'Sign-up, teams, bracket and results.' },
    pages: { name: 'Pages', description: 'Your own pages, for example with rules or directions.' },
  },
  parts: {
    'tournament-times': 'Tournament times in the schedule',
    'file-cards': 'File cards in the chat',
    notifications: 'Notifications (bell)',
  },
};
