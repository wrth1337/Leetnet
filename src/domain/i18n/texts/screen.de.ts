export const screen = {
  // Browser title and the name of the entry in the user menu.
  title: 'Beamer-Ansicht',
  programme: 'Programm',
  now: 'Jetzt',
  next: 'Als Nächstes',
  more: (count: number) => `und ${count} weitere`,
  announcement: 'Ankündigung',
  poll: {
    label: 'Offene Umfrage',
    voters: (count: number): string => (count === 0 ? 'Noch keine Stimmen'
      : count === 1 ? '1 Person hat abgestimmt' : `${count} Personen haben abgestimmt`),
    ends: (time: string) => `Endet ${time}`,
    hint: 'Abstimmen in Leetnet unter Ankündigungen',
  },
  tournament: {
    label: 'Turnier',
    // A place nobody has reached yet.
    open: 'Offen',
    winner: 'Sieger',
    noAttempts: 'Noch kein gültiger Versuch',
  },
  results: 'Letzte Ergebnisse',
  stages: { table: 'Tabelle', groups: 'Gruppenphase', ranking: 'Rangliste' },
  columns: {
    place: { short: 'Pl.', long: 'Platz' },
    name: { short: 'Teilnehmer', long: 'Teilnehmer' },
    played: { short: 'Sp.', long: 'Spiele' },
    difference: { short: 'Diff.', long: 'Differenz' },
    points: { short: 'Pkt.', long: 'Punkte' },
    best: { short: 'Bestwert', long: 'Bestwert' },
  },
  page: 'Infos',
  pageCut: '… Die ganze Seite steht in Leetnet.',
  figures: 'LAN in Zahlen',
  totals: 'LAN-Zahlen',
  tiles: {
    online: 'gerade online',
    messages: (count: number): string => (count === 1 ? 'Chat-Nachricht' : 'Chat-Nachrichten'),
    participants: 'Teilnehmer',
    files: (count: number): string => (count === 1 ? 'geteilte Datei' : 'geteilte Dateien'),
  },
  bar: {
    online: 'online',
    messages: (count: number): string => (count === 1 ? 'Nachricht' : 'Nachrichten'),
    participants: 'Teilnehmer',
  },
  loadFailed: 'Die Inhalte konnten nicht geladen werden. Es wird weiter versucht.',
  forbidden: 'Du hast keinen Zugriff auf die Beamer-Ansicht.',
  enterFullscreen: 'Vollbild',
  leaveFullscreen: 'Vollbild verlassen',
  back: 'Zurück zu Leetnet',
  controls: 'Bedienung der Beamer-Ansicht',
};
