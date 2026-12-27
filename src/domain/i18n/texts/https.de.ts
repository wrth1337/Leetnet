export const https = {
  title: 'HTTPS-Zertifikat',
  signInLink: 'Warnung des Browsers? Zertifikat einrichten',
  warning: {
    title: 'Die Warnung des Browsers',
    text: 'Diese Seite ist verschlüsselt, ihr Zertifikat hat aber der Server der LAN-Party selbst erstellt. Deshalb warnt dein Browser beim ersten Aufruf. Einmal bestätigen genügt: In Chrome und Edge „Erweitert“ und „Weiter zu …“, in Firefox „Erweitert“ und „Risiko akzeptieren und fortfahren“, in Safari „Details einblenden“ und „diese Website besuchen“.',
  },
  certificate: {
    title: 'Ohne Warnung: Stammzertifikat installieren',
    text: 'Das ist freiwillig. Installiere das Zertifikat nur, wenn du der Orga vertraust, und entferne es nach der Party wieder. Es gilt nur für Adressen im lokalen Netz und für diesen Server. Wer sichergehen will, vergleicht den Fingerabdruck beim Installieren mit dem, den die Orga mit „leetnet status“ sieht.',
    download: 'Stammzertifikat herunterladen',
  },
  devices: [
    {
      name: 'Windows (Chrome, Edge)',
      steps: [
        'Die heruntergeladene Datei öffnen und „Zertifikat installieren“ wählen.',
        '„Aktueller Benutzer“, dann „Alle Zertifikate in folgendem Speicher speichern“.',
        '„Vertrauenswürdige Stammzertifizierungsstellen“ auswählen, abschließen und die Rückfrage bestätigen.',
        'Den Browser neu starten.',
      ],
    },
    {
      name: 'macOS',
      steps: [
        'Die Datei öffnen, sie landet in der Schlüsselbundverwaltung.',
        'Das Zertifikat „Leetnet …“ doppelt anklicken und „Vertrauen“ aufklappen.',
        'Bei „Bei Verwendung dieses Zertifikats“ „Immer vertrauen“ wählen und den Browser neu starten.',
      ],
    },
    {
      name: 'Android',
      steps: [
        'Die Datei herunterladen.',
        'In den Einstellungen nach „CA-Zertifikat“ suchen (meist unter Sicherheit, „Verschlüsselung & Anmeldedaten“).',
        '„CA-Zertifikat“ installieren und die Datei auswählen.',
      ],
    },
    {
      name: 'iPhone und iPad',
      steps: [
        'Die Datei in Safari herunterladen und das Laden des Profils erlauben.',
        'In den Einstellungen „Profil geladen“ öffnen und installieren.',
        'Unter „Allgemein“, „Info“, „Zertifikatsvertrauenseinstellungen“ das volle Vertrauen für das Zertifikat einschalten.',
      ],
    },
    {
      name: 'Linux (Chrome, Chromium)',
      steps: [
        'chrome://certificate-manager öffnen.',
        'Bei den eigenen Zertifikaten die Datei als vertrauenswürdiges Zertifikat importieren.',
        'Den Browser neu starten.',
      ],
    },
    {
      name: 'Firefox',
      steps: [
        'Einstellungen, „Datenschutz & Sicherheit“, „Zertifikate anzeigen“.',
        'Im Reiter „Zertifizierungsstellen“ die Datei importieren.',
        '„Dieser CA vertrauen, um Websites zu identifizieren“ ankreuzen.',
      ],
    },
  ],
};
