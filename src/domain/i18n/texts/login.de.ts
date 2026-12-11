export const login = {
  title: 'Anmeldung',
  nickname: 'Nickname',
  password: 'Passwort',
  submit: 'Anmelden',
  unavailable: 'Die Anmeldung ist gerade nicht verfügbar. Versuche es erneut.',
  invalidCredentials: 'Nickname oder Passwort ist ungültig.',
  throttled: (minutes: number) => `Zu viele Fehlversuche. Warte bis zu ${minutes} Minuten und versuche es dann erneut.`,
  required: 'Melde dich an, um fortzufahren.',
  welcomeEyebrow: 'Willkommen im LAN',
  welcomeHeading: 'Dein Portal für die LAN-Party.',
  welcomeCopy: (partyName: string) => `${partyName} bringt alles zusammen, was du für deine LAN-Party brauchst.`,
  welcomeWithoutName: 'Der LAN-Name ist gerade nicht verfügbar.',
};
