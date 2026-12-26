export const common = {
  skipToContent: 'Zum Inhalt springen',
  unavailablePartyName: 'LAN-Name nicht verfügbar',
  copy: 'Kopieren',
  copied: 'Kopiert.',
  copiedShort: 'Kopiert',
  copyInline: (code: string) => `„${code}“ kopieren`,
  copyBlock: 'Codeblock kopieren',
  copyByHand: 'Bitte markieren und mit Strg+C kopieren.',
  closeMessage: 'Meldung schließen',
  messages: 'Hinweise',
  cancel: 'Abbrechen',
  // Someone else saved while the form was open.
  conflict: {
    title: (who: string | null, when: string) => `Inzwischen ${who ? `von ${who} ` : ''}${when} geändert`,
    at: (time: string) => `um ${time}`,
    on: (moment: string) => `am ${moment}`,
    intro: 'Es wurde noch nichts überschrieben. Deine Eingabe bleibt erhalten.',
    theirs: 'Neuere Fassung',
    mine: 'Deine Fassung',
    load: 'Neuere Fassung laden',
    overwrite: 'Trotzdem meine Fassung speichern',
    keptTitle: 'Deine Eingabe',
    keptHelp: 'Dein Stand vor dem Laden der neueren Fassung. Er wird nicht gespeichert.',
    hide: 'Ausblenden',
  },
  // The button of a row's menu.
  rowActions: (name: string) => `Aktionen: ${name}`,
  // Answers of the shared frame of the route handlers.
  invalidRequest: 'Ungültige Anfrage.',
  signInUnavailable: 'Die Anmeldung ist gerade nicht verfügbar.',
  signInRequired: 'Bitte melde dich an.',
  unreachable: 'Der Server ist nicht erreichbar. Versuche es erneut.',
  requestFailed: 'Die Anfrage ist fehlgeschlagen.',
  sessionEnded: 'Du bist abgemeldet. Die Anzeige wird nicht mehr aktualisiert.',
  signIn: 'Anmelden',
  outcomeUnknown: 'Der Server hat nicht geantwortet. Ob die Änderung gespeichert wurde, ist unklar. Prüfe den Stand, bevor du es erneut versuchst.',
  changeFailed: 'Die Änderung konnte nicht gespeichert werden. Versuche es erneut.',

  // The two default groups, shown under these names for as long as nobody renamed them.
  defaultGroupNames: { admin: 'Admin', participants: 'Teilnehmer' },
  adminBadge: 'Admin',
  // Read out after a mention of the signed-in account in a chat message.
  mentionsYou: 'erwähnt dich',
  // The system chat room, shown under this name for as long as it exists; no other room may take it.
  systemRoomName: 'Allgemein',
  // Shared building blocks.
  close: 'Schließen',
  back: 'Zurück',
  loading: 'Lädt …',
  breadcrumb: 'Brotkrumenpfad',
  detailsOf: (title: string) => `Details: ${title}`,
  choose: 'Bitte wählen',
  colorLegend: 'Farbe',
  groupColors: {
    neutral: 'Neutral', red: 'Rot', orange: 'Orange', yellow: 'Gelb', green: 'Grün', teal: 'Türkis', blue: 'Blau',
    purple: 'Lila', pink: 'Pink',
  },
  // What a form sent without JavaScript reports when it comes back.
  formFailures: {
    forbidden: 'Du hast dafür kein Recht. Es wurde nichts geändert.',
    'not-found': 'Der Eintrag existiert nicht mehr. Lade die Seite neu.',
    conflict: 'Das passt nicht mehr zum aktuellen Stand. Lade die Seite neu und versuche es erneut.',
    invalid: 'Die Eingabe war ungültig. Es wurde nichts geändert.',
    failed: 'Die Änderung konnte nicht gespeichert werden. Versuche es erneut.',
  },
};
