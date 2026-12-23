import type { FeatureKey, FeaturePartKey } from '@/domain/features';

export const features = {
  heading: 'Funktionen',
  hint: 'Ausgeschaltete Funktionen verschwinden für alle. Ihre Daten bleiben erhalten.',
  // Shown by the addresses of a switched-off area, in the browser title and in the answers of its entries.
  offTitle: 'Diese Funktion ist ausgeschaltet',
  offMessage: 'Diese Funktion ist ausgeschaltet.',
  offStatus: 'Die Orga hat diesen Bereich ausgeschaltet. Wenn du ihn brauchst, wende dich an sie.',
  adminHint: (name: string) => `Diese Funktion ist ausgeschaltet: „${name}“ ist für niemanden sichtbar, Änderungen sind gesperrt.`,
  switchOn: 'Unter „Einstellungen“ einschalten',
  switchFailed: 'Die Funktion konnte nicht umgeschaltet werden.',
  switchFailedRetry: 'Die Funktion konnte nicht umgeschaltet werden. Versuche es erneut.',
  switchOffTitle: (name: string) => `${name} ausschalten?`,
  switchOffBody: (name: string) => `„${name}“ verschwindet sofort für alle. Die Daten bleiben erhalten und sind nach dem Einschalten wieder da.`,
  alsoDisappear: 'Außerdem verschwinden:',
  filesWarning: 'Laufende Downloads werden abgebrochen, angefangene Uploads verworfen.',
  switchOff: 'Ausschalten',
  noAdminAccess: 'Du hast keinen Zugriff auf die Verwaltung.',
  unknown: 'Diese Funktion gibt es nicht.',
  chooseState: 'Wähle, ob die Funktion ein- oder ausgeschaltet sein soll.',
  items: {
    chat: { name: 'Chat', description: 'Chaträume und Direktnachrichten.' },
    files: { name: 'Dateiablage', description: 'Dateien hochladen, ordnen und herunterladen.' },
    announcements: { name: 'Ankündigungen', description: 'Neuigkeiten der Orga mit Kommentaren.' },
    schedule: { name: 'Programm', description: 'Der Zeitplan der LAN-Party.' },
    tournaments: { name: 'Turniere', description: 'Anmeldung, Teams, Spielplan und Ergebnisse.' },
    pages: { name: 'Seiten', description: 'Eigene Seiten, etwa mit Regeln oder Anfahrt.' },
    presence: { name: 'Online-Status', description: 'Zeigt, wer gerade im Server ist.' },
    mentions: { name: 'Erwähnungen', description: 'Personen im Chat mit @ erwähnen.' },
    reactions: { name: 'Reaktionen', description: 'Auf Chatnachrichten mit Emojis reagieren.' },
    polls: { name: 'Umfragen', description: 'Umfragen an Ankündigungen.' },
  } satisfies Record<FeatureKey, { name: string; description: string }>,
  parts: {
    'tournament-times': 'Turnierzeiten im Programm',
    'file-cards': 'Dateikarten im Chat',
    notifications: 'Benachrichtigungen (Glocke)',
  } satisfies Record<FeaturePartKey, string>,
};
