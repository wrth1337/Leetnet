# Durchsicht v0.6 (Schritt 0.6-01)

Stand: 8. Dezember 2026, Arbeitskopie auf `main` (v0.1 bis v0.5 umgesetzt, LAN-Abnahmen und 0.4-08 zurückgestellt). Der Bericht enthält Befunde und Vorschläge. Anwendungscode wurde nicht geändert. Die Auswahl des Nutzers wird im Arbeitsplan als 0.6-01a, 0.6-01b usw. eingetragen.

Schwere: **hoch** = stört den Betrieb auf einer LAN-Party mit etwa 60 Personen spürbar oder öffnet eine ausnutzbare Lücke · **mittel** = Fehler oder Lücke mit begrenzter Wirkung · **niedrig** = Verbesserung, Härtung oder Uneinheitlichkeit.

## Übersicht nach Schwere

| Schwere | Befund | Kurz | Ort |
| --- | --- | --- | --- |
| hoch | L1 | Ungelesen-Zähler laden bei jeder Nachricht den ganzen Rückstand | `src/server/unread.ts`, `src/ui/chat/unread-chats.tsx` |
| hoch | S1 | Upload-Reservierungen ohne Grenze je Konto | `src/server/files/uploads.ts` |
| mittel | S2 | Laufende Downloads enden nur beim Löschen | `src/server/files/running-downloads.ts` |
| mittel | F1 | Volle Seitenwechsel unterbrechen Uploads und Live-Verbindung | `src/ui/components/app-sidebar.tsx`, `user-menu.tsx` |
| mittel | L2 | Dateivorschau lädt die Originaldatei | `src/ui/files/file-table.tsx` |
| niedrig–mittel | S3 | Login-Drosselung je Adresse und Nickname, hinter Proxy für alle gemeinsam | `src/server/accounts/sessions.ts`, `src/server/main.ts` |
| niedrig–mittel | S6 | Betrieb hinter HTTPS-Proxy ungeprüft | `src/app/auth-http.ts`, `src/server/realtime/socket-server.ts` |
| entschieden | D1 | Neues Leserecht macht den ganzen Raumverlauf ungelesen | `src/server/unread.ts` |
| niedrig | S4 | Nicknames ohne Zeichenregeln | `src/domain/credentials.ts` |
| niedrig | S5 | Kein Ratenlimit für Kommentare, keine Skript-CSP | Kommentarroute, `next.config.mjs` |
| niedrig | L3 | Unbegrenzte Listen | `src/server/announcements.ts`, `src/server/unread.ts` |
| niedrig | D2 | Skinname „CS 1.6“ widerspricht der eigenen Regel | `src/domain/skins.ts` |
| niedrig | D3 | Verwaltungs-APIs prüfen Eingaben vor dem Recht | `src/app/admin/api/…` |
| niedrig | V1 | CS-1.6-Pixelschrift: Lücke vor „A“ | `scripts/build-cs16-font.py` |
| niedrig | V2–V5 | Kopfzeile schmal, Titel und Begriffe, Überschriftenebenen, Kleinigkeiten | siehe unten |
| niedrig | W | Arbeitsplantitel, README-Migrationstabelle | Dokumente |

Die Abschnitte darunter sind nach Art gegliedert und innerhalb jeder Art nach Schwere geordnet.

## Vorgehen

- **Testdaten:** gebaute App gegen eine isolierte Testdatenbank (Fixture `startInstalledWebApp`). Daten: acht Konten (Admin, Teilnehmer, Redaktion, Küche, Orga, ein deaktiviertes Konto und weitere), Gruppen Turnierleitung, Redaktion (`pages.publish`), Küche (`announcements.publish`), Orga und eine Gruppe mit HTML im Namen. Seiten mit Unterseite, Ankündigungen mit Kommentaren und eine zurückgezogene Ankündigung. Räume Allgemein, Turniere, Orga intern (25 Nachrichten) und Orga-Infos, in dem Teilnehmer nur lesen dürfen. Dazu 1:1-Chats, Dateien in mehreren Kategorien, darunter eine nur für Admins und eine `text/html`-Datei, ein unvollständiger Upload und Benachrichtigungen. Absichtlich bösartige Eingaben: Markdown mit `javascript:`-/`data:`-Links und Roh-HTML, Kommentare, Chatnachrichten, Datei- und Kategorienamen mit `<script>`/`<img onerror>`.
- **Ansichten:** 73 Ansichten (Seiten, Dialoge, Menüs, Detailpanels, leere Zustände) je in beiden Skins bei 1440, 1280 und 390 px, also 438 Aufnahmen. Rollen: abgemeldet, Teilnehmer, Redaktion, Küche, Orga, Admin. Je Aufnahme wurden horizontaler Überlauf, unbeschriftete Bedienelemente, doppelte IDs, Überschriftenfolge, `javascript:`/`data:`-Links und ausgeführte Skripte maschinell geprüft und die Bilder als Kontaktabzüge durchgesehen.
- **Proben über HTTP und Socket.IO:** alle 35 schreibenden Route-Handler ohne `Origin` und mit fremdem `Origin`, Rechte an fremden Ressourcen, Socket-Verbindung mit fremdem Origin, `chat:join`/`chat:send` in Räumen ohne Leserecht, ohne Schreibrecht, an sich selbst, an deaktivierte Konten, mit ungültiger UUID und überlanger Nachricht, Upload in eine Kategorie mit reinem Downloadrecht, Download fremder und nur für Admins freigegebener Dateien, Kopfzeilen der Downloads.
- **Code:** Rahmen der Route-Handler, Sitzungen, Rechte, Uploads und Downloads, Ungelesen- und Benachrichtigungszähler, Echtzeit-Hub, Markdown, Migrationen V001–V019, Client-Hooks für Live-Daten.

### Ohne Befund

- Kein horizontaler Überlauf und keine doppelten IDs in 438 Aufnahmen. Bedienelemente ohne Namen gibt es nur bei versteckten Dateieingaben, die über ihre beschrifteten Knöpfe bedient werden.
- Kein eingeschleustes Skript wird ausgeführt. Markdown, Kommentare, Chat, Datei-, Kategorie- und Gruppennamen erscheinen als Text. Es gibt keine `javascript:`- oder `data:`-Links.
- Alle 35 schreibenden Einstiege antworten ohne oder mit fremdem `Origin` mit 403. Socket.IO weist fremde Origins ab.
- Socket-Rechte: Ein Raum, den das Konto nur lesen darf, liefert `forbidden`. Ein Raum ohne Leserecht, das eigene Konto und deaktivierte Konten liefern `not-found`. Eine ungültige UUID liefert `invalid`, mehr als 2000 Zeichen liefern `too-long`.
- Ein Upload in eine Kategorie mit reinem Downloadrecht liefert 403. Eine Datei, die nur Admins sehen dürfen, liefert für Teilnehmer 404. Downloads haben `Content-Disposition: attachment`, `Content-Security-Policy: default-src 'none'; sandbox` und `nosniff`. Auch die `text/html`-Datei wird nicht dargestellt.
- Die Konsole zeigt nur die erwarteten 403/404 der Proben. Das Serverlog enthält nur die Next-Warnung zum Workspace-Wurzelverzeichnis, die aus dem Testbuild-Verzeichnis stammt.
- Sitzungsende: Abmelden, Deaktivieren und Passwortreset beenden Sitzungen und Socket-Verbindungen, Rechteentzug beendet die Chat-Zustellung (`src/server/realtime/hub.ts`, geprüft in `tests/integration/realtime-access.test.ts`). Für Downloads gilt das nicht, siehe S2.
- Indizes: Die Abfragen für Chatverlauf, Lesestand, Uploads und Dateien sind abgedeckt. `UNIQUE (sender_id, client_message_id)` indiziert auch `sender_id`. Fehlende Indizes betreffen nur kleine Tabellen und sind kein Befund.

## Leistung

### L1 · Ungelesen-Zähler laden den ganzen Rückstand bei jeder Nachricht – hoch

- **Ort:** `src/server/unread.ts:17` (`loadMessagesAfter`), `:65` (`countUnread`), `:77` (`loadUnread`), `:123` (`loadFirstUnread`); `src/ui/chat/unread-chats.tsx:16`; Regel `isUnreadFor` in `src/domain/unread.ts:28`.
- **Auswirkung:** Für jeden lesbaren Chat holt der Server alle Nachrichtenzeilen nach der Leseposition nach Node und zählt sie dort. `UnreadChatsProvider` lädt `/chat/unread` bei jedem `chat:message`, `chat:removed` usw. neu. `useLiveData` (`src/ui/realtime/use-live-data.ts:11`) lässt zwar je Tab nur eine Anfrage gleichzeitig laufen und fasst weitere Signale zu einem Nachladen zusammen. Trotzdem löst jede Nachricht in Allgemein bei etwa 60 Konten und jedem offenen Tab eine Abfrage aus, die den gesamten ungelesenen Verlauf aus der Datenbank liest. `loadFirstUnread` lädt beim Öffnen eines Chats ebenfalls den ganzen Rückstand. Bei Konten, die Allgemein nie öffnen, sind das am zweiten Abend Tausende Zeilen pro Nachricht. Zusammen mit D1 wächst die Last mit jedem Raum, den man lesen darf. `files:changed` und `notifications:changed` gehen ebenfalls an alle, und jeder Client lädt daraufhin neu. Dieser zweite Effekt ist kleiner.
- **Vorschlag:** Die Zählung in SQL ausführen und bei 100 begrenzen (`count(*)` über `LIMIT 100`, Anzeige „99+“), statt Zeilen zu übertragen. Die Regel, was als ungelesen zählt (`isUnreadFor`: nicht eigene, nicht entfernte Nachrichten, nur mit Zugriff), darf danach nur an einer Stelle stehen, also entweder in der Domain mit SQL als reiner Abfrage oder bewusst nach SQL verlegt, nicht doppelt (AGENTS.md). Zusätzlich das Nachladen kurz verzögern (etwa 300 ms), damit Nachrichtenfolgen nur eine Abfrage auslösen, oder den Zähler mit dem Ereignis mitschicken. Ein Integrationstest misst die Zahl der Abfragen bzw. Zeilen bei großem Rückstand.

### L2 · Dateivorschau lädt die Originaldatei – mittel

- **Ort:** `src/ui/files/file-table.tsx:41` (`<img src=/files/${id}>` für das 32-px-Vorschaubild), Grenze `LANTERN_PREVIEW_MAX_MB` (Vorgabe 10).
- **Auswirkung:** Eine Kategorie mit 30 Fotos zu je 8 MB lädt für die Tabelle 240 MB herunter. Die Bilder haben `loading="lazy"`, und dank ETag beantwortet der Server ein späteres `files:changed` nur mit 304. Der erste Aufruf jeder Kategorie überträgt aber die Originale und belastet Server und Browser.
- **Vorschlag:** Vorschaubilder serverseitig beim Upload-Abschluss erzeugen (kleines WebP/JPEG neben der Datei) oder bis dahin die Vorgabe auf etwa 1 MB senken.

### L3 · Unbegrenzte Listen – niedrig

- **Ort:** `src/server/announcements.ts` (`listActiveAnnouncements` mit vollem Text für die Startseite), `src/server/unread.ts:77` (liest bei jedem Aufruf alle Ankündigungen).
- **Auswirkung:** Bei einer Party mit einigen Dutzend Ankündigungen unkritisch, wächst aber mit jeder Veranstaltung, wenn die Datenbank weiterverwendet wird.
- **Vorschlag:** Startseite auf die neuesten N mit Kurzfassung begrenzen. Ungelesene Ankündigungen in SQL zählen, zusammen mit L1.

## Sicherheit

### S1 · Upload-Reservierungen ohne Grenze je Konto – hoch

- **Ort:** `src/server/files/uploads.ts:152` (`createUpload`), Summe der Reservierungen `:172`.
- **Auswirkung:** Eine Upload-Sitzung reserviert sofort ihre angekündigte Größe (`declared_size - received_bytes`), auch ohne ein einziges Byte. Häufigster Fall: Abgebrochene große Uploads (Tab geschlossen, Rechner aus) halten ihren Platz 24 h fest. Ein Teilnehmer mit Uploadrecht kann daher Sitzungen öffnen, die zusammen den ganzen freien Speicher ankündigen, und so alle Uploads bis zum Ablauf nach `LANTERN_UPLOAD_EXPIRY_HOURS` (24 h) blockieren. Das gelingt auch versehentlich, etwa mit mehreren abgebrochenen 50-GB-Uploads. Admins sehen solche Sitzungen nicht. Beenden können sie sie nur indirekt: Nach Entzug des Uploadrechts oder Deaktivieren des Kontos verwirft `sweepUploads` (`uploads.ts:424`) sie beim nächsten Lauf.
- **Vorschlag:** Offene Sitzungen und reservierte Bytes je Konto begrenzen (etwa 3 Sitzungen bzw. ein Viertel des freien Speichers). Sitzungen ohne Fortschritt nach kurzer Zeit (etwa 30 min) verfallen lassen. Unter Verwaltung → Dateiablage eine Liste offener Uploads mit „Abbrechen“ anbieten.

### S2 · Laufende Downloads enden nur beim Löschen – mittel

- **Ort:** `src/server/files/running-downloads.ts` (`endDownloads`), einziger Aufruf `src/server/files/manage.ts:84`.
- **Auswirkung:** Wird einem Konto das Recht entzogen, die Datei in eine Kategorie ohne Recht verschoben, das Konto deaktiviert oder sein Passwort zurückgesetzt, läuft ein begonnener Download (z. B. ein 40-GB-Image) bis zum Ende weiter. Chatverbindungen beenden dagegen bei Rechteentzug und Sitzungsende die Zustellung sofort (`tests/integration/realtime-access.test.ts`). Dateien verhalten sich also anders als Chats. Die geplante Download-Steuerung (Produktplan, Admins brechen laufende Downloads ab) braucht dieselbe Registrierung je Konto.
- **Vorschlag:** Downloads zusätzlich je Konto registrieren. Beim Beenden von Sitzungen alle Downloads des Kontos beenden, bei Rechte- oder Kategorieänderungen die betroffenen Downloads neu prüfen. Integrationstest mit gedrosseltem Leser.

### S3 · Login-Drosselung nur je Adresse und Nickname – niedrig bis mittel

- **Ort:** `src/server/accounts/sessions.ts:56` (Schlüssel `login:${address}:${account}`).
- **Auswirkung:** Eine Adresse kann beliebig viele verschiedene Nicknames je fünfmal probieren. Jede Probe kostet einen scrypt-Durchlauf. Ein einzelner Rechner im LAN kann so den Server-CPU auslasten. Das Erraten bleibt nur je Konto begrenzt: Ein häufiges Passwort lässt sich von einer Adresse aus gegen alle etwa 60 Nicknames probieren (Password-Spraying). Hinter dem in der README beschriebenen Proxy haben außerdem alle Clients dieselbe Adresse (`src/server/main.ts:25` nimmt `socket.remoteAddress`). Dann sperren fünf Fehlversuche eines Fremden das Konto fünf Minuten lang für alle.
- **Vorschlag:** Zusätzlich eine Grenze je Adresse über alle Nicknames (etwa 30 Fehlversuche pro Minute). Die Client-Adresse hinter dem Proxy zusammen mit S6 aus `X-Forwarded-For` bestimmen, nur bei ausdrücklich vertrautem Proxy.

### S4 · Nicknames ohne Zeichenregeln – niedrig

- **Ort:** `src/domain/credentials.ts:7` (`normalizeNickname` erlaubt alle Zeichen außer Steuerzeichen).
- **Auswirkung:** Verwechselbare Namen wie „Аdmin“ mit kyrillischem А oder Namen mit unsichtbaren Zeichen (Zero-Width) sind möglich. Im Chat kann sich so jemand als Orga ausgeben.
- **Vorschlag:** Nicknames auf Buchstaben einer Schrift, Ziffern und wenige Satzzeichen begrenzen, Unicode NFKC normalisieren und unsichtbare Zeichen ablehnen. Vorhandene Konten bleiben gültig, nur neue Namen und Umbenennungen werden geprüft.

### S5 · Kein Ratenlimit für Kommentare und Inhalte, keine Skript-CSP – niedrig

- **Ort:** `src/app/announcements/[id]/comments/route.ts` und `src/server/comments.ts`; `next.config.mjs` (keine `Content-Security-Policy` für Seiten).
- **Auswirkung:** Ein Konto kann Kommentare in Schleife absenden und so eine Ankündigung unlesbar machen und die Datenbank füllen. Benachrichtigungen lösen Kommentare nicht aus. Eingeschleustes HTML wird zwar nirgends ausgeführt (siehe „Ohne Befund“), aber eine CSP wäre die zweite Sicherung, falls ein Darstellungsfehler hinzukommt.
- **Vorschlag:** Das vorhandene Limit aus `rate-limiter.ts` auch für Kommentare nutzen. Eine CSP mit `script-src 'self'` getrennt prüfen: Ein Nonce für Next-Inline-Skripte macht alle Seiten dynamisch und betrifft das ganze Rendering.

### S6 · Betrieb hinter HTTPS-Proxy ungeprüft – niedrig bis mittel

- **Ort:** `src/app/auth-http.ts:15` (Origin-Vergleich mit `request.nextUrl.protocol`) und `:29` (`secure`-Cookie), `src/server/realtime/socket-server.ts:22` (wertet `x-forwarded-proto` aus); README, Abschnitt Proxy.
- **Auswirkung:** HTTP-Handler und Socket bestimmen das Protokoll unterschiedlich. Hinter einem TLS-Proxy könnte der Origin-Vergleich alle schreibenden Anfragen mit 403 ablehnen oder das Cookie ohne `Secure` gesetzt werden. Die README beschreibt den Proxy, aber nicht TLS. Der Produktplan sieht HTTPS für Systembenachrichtigungen vor (0.4-08 zurückgestellt).
- **Vorschlag:** Das Protokoll an einer Stelle bestimmen (Next-Einstieg und Socket gleich, `x-forwarded-proto` nur mit Opt-in wie `LANTERN_TRUST_PROXY`). Einen Systemtest mit TLS-Proxy anlegen und TLS in der README beschreiben. Mit 0.4-08 zusammen umsetzen.

## Fehler

### F1 · Volle Seitenwechsel unterbrechen Uploads und Live-Verbindung – mittel

- **Ort:** `src/ui/components/app-sidebar.tsx:22` (Marke `<a href="/">`) und `:197` (Verwaltungseinträge als `<a>`), `src/ui/components/user-menu.tsx:31` („Mein Konto“). Außerdem Inhaltslinks in Listenzeilen, Brotkrumen in `view-header`, Tab-Links, Verwaltungsübersicht und Ankündigungsliste.
- **Auswirkung:** Diese Links laden die ganze Seite neu. Läuft ein Upload, erscheint die Rückfrage des Browsers. Bestätigt man sie, gilt der Upload als „abgelöst“ und muss neu begonnen werden. Der Socket verbindet sich neu, und alle Zähler laden erneut. Der Kommentar in `src/ui/files/uploads.ts` geht davon aus, dass die Seitenleiste ohne Neuladen wechselt, was nur für einen Teil der Einträge stimmt.
- **Vorschlag:** Für Ziele innerhalb der App überall `next/link` verwenden (eine gemeinsame Link-Komponente in `src/ui/components/`). Ein Browsertest startet einen Upload, wechselt über Seitenleiste, Marke und Benutzermenü die Seite und prüft, dass der Upload weiterläuft.

## Denkfehler und offene Fragen

### D1 · Neues Leserecht macht den ganzen Raumverlauf ungelesen – entschieden

- **Ort:** `src/server/unread.ts` (Leseposition fehlt, dann zählt alles ab Kontoerstellung).
- **Auswirkung:** Bekommt ein Konto nachträglich Zugang zu einem Raum, zeigt der Zähler sofort „99+“ für den gesamten Verlauf seit Kontoerstellung. Ob das gewollt ist, steht nicht im Produktplan.
- **Entscheidung:** Ab der Freigabe. Ältere Nachrichten sind lesbar, zählen aber nicht als ungelesen (Produktplan „Lesestand“, umgesetzt in 0.6-01a).

### D2 · Skinname „CS 1.6“ widerspricht der eigenen Regel – niedrig

- **Ort:** `src/domain/skins.ts:4` (`label: 'CS 1.6'`), Bezeichnung in Arbeitsplan, Designsystem und Tests; Regel im Arbeitsplan, Abschnitt „Neue Skins“ (vor 0.6-07 und 0.6-08): „Skin-Namen ohne Markennamen wählen …, damit LANtern frei veröffentlicht werden kann.“
- **Auswirkung:** Der vorhandene Skin trägt den Namen eines Spiels. Für die Veröffentlichung ist das dieselbe Frage wie bei den neuen Skins.
- **Vorschlag:** Anzeigenamen neutral wählen (etwa „Konsole“ oder „Retro-Grün“), die interne ID `cs16` darf bleiben. Dokumente angleichen.

### D3 · Verwaltungs-APIs prüfen Eingaben vor dem Recht – niedrig

- **Ort:** z. B. `/admin/api/pages/1` (422), `/admin/api/rooms/2` (`src/app/admin/api/rooms/[id]/route.ts:12` prüft `intent` vor dem Recht), `/admin/api/participants/2`, `/admin/api/groups/5`, `/admin/api/file-categories/1` (je 400) mit Teilnehmerkonto und ungültigem Körper.
- **Auswirkung:** Nicht-Admins erhalten bei falscher Eingabe 400/422 statt 403. Daten werden nicht preisgegeben, aber die Antworten verraten den Aufbau der Schnittstelle und weichen von der Referenz `admin/api/party-name` ab.
- **Vorschlag:** In allen Verwaltungs-Handlern das Recht vor der Validierung prüfen. Ein generischer Test ruft jeden Handler als Teilnehmer mit leerem Körper auf und erwartet 403.

## Verbesserungen an Oberfläche und Begriffen

### V1 · CS-1.6-Pixelschrift: Lücke vor „A“ – niedrig (sichtbar auf jeder Seite)

- **Ort:** `public/fonts/ArialPixel-LANtern.ttf`, erzeugt durch `scripts/build-cs16-font.py`.
- **Auswirkung:** Vor dem „A“ steht eine Lücke. Marke und Überschriften lesen sich als „L ANtern“ bzw. „L AN-Party“. Ursache ist nicht das „L“ (Vorschub 384, rechts ein Pixel frei wie bei E, H und N), sondern der linke Abstand des „A“ von 128 Einheiten (2 Pixel). Kein anderer Großbuchstabe hat so viel, Q und R haben 1 Pixel. Beleg: [cs16-pixelschrift-l.png](review-0.6/cs16-pixelschrift-l.png).
- **Vorschlag:** Im Build-Skript das „A“ um einen Pixel nach links setzen (linker Abstand und Vorschub je um 64 verringern). Ein Browsertest misst, dass der Abstand zwischen „L“ und „A“ dem zwischen „L“ und „E“ entspricht.

### V2 · Abgemeldet bei 390 px: „Powered by LANtern“ als zweite Kopfzeile – niedrig

- **Ort:** Kopfbereich der abgemeldeten Ansicht (`src/app/layout.tsx` bzw. Kopfkomponente).
- **Auswirkung:** Bei schmaler Breite bricht der Hinweis unter die Kopfleiste um und kostet eine Zeile über dem Anmeldeformular. Beleg: [abgemeldet-schmal-powered-by.png](review-0.6/abgemeldet-schmal-powered-by.png).
- **Vorschlag:** Den Hinweis schmal ausblenden oder in die Fußzeile verschieben.

### V3 · Titel und Begriffe uneinheitlich – niedrig

- `/files/3` ohne Zugriff hat den Browsertitel „(3) LANtern“ statt „Nicht gefunden“ wie die übrigen Ressourcen (`notFoundTitle`).
- „Neue Seite“/„Neue Ankündigung“ (Browsertitel, Knöpfe in der Verwaltung) gegenüber „Seite verfassen“/„Ankündigung verfassen“ (Überschriften, Knöpfe auf der Startseite). Ein Begriff je Aktion.
- Die Chat-Moderation nennt den Knopf „Löschen“, Verwaltung und Dateiablage nennen endgültiges Entfernen „Endgültig löschen“ (Designsystem, Muster). Die Regel gilt dort nur für Verwaltung und Dateiablage. Zu klären ist, ob sie auch für die Moderation gelten soll.

### V4 · Überschriftenebenen – niedrig (Barrierefreiheit)

- **Ort:** `src/ui/markdown.tsx:23` (`#` → h2, `##` → h3), `src/ui/admin/groups-view.tsx:133` (h1 → h3 für Gruppennamen).
- **Auswirkung:** Ein üblicher Seitentext mit „## Abschnitt“ springt nach dem Seitentitel (h1) auf h3. Die Gruppenübersicht überspringt h2. Screenreader-Navigation nach Ebenen wird dadurch lückenhaft.
- **Vorschlag:** Markdown-Ebenen relativ zum Seitentitel abbilden, sodass die oberste verwendete Ebene zu h2 wird. In der Gruppenübersicht h2 verwenden.

### V5 · Kleinigkeiten – niedrig

- Nach fehlgeschlagener Anmeldung ist das Nickname-Feld leer und muss neu eingegeben werden.
- Dateilinks erscheinen in der Vorschau der Chatliste als rohe Adresse. Das entspricht dem Produktplan und ist nur ein Hinweis.

### W · Dokumente

- Der Titel des Arbeitsplans lautet „Arbeitsplan für v0.1 bis v0.4“, der Plan reicht aber bis v0.6.
- In der Migrationstabelle der README fehlt die Zeile für V014. Sie wird nur weiter unten im Fließtext erwähnt.

## Testlücken

- Keine Messung der Ungelesen-Zählung bei großem Rückstand (L1).
- Keine Tests für Upload-Reservierungen je Konto und verwaiste Sitzungen (S1).
- Kein Test, dass Downloads bei Rechteentzug oder Deaktivierung enden (S2).
- Die Origin-Abweisung wird nur an einzelnen Einstiegen getestet. Ein generischer Test über alle Route-Handler würde neue Einstiege automatisch erfassen, ebenso die Reihenfolge Recht vor Validierung (D3).
- Kein Browsertest, dass ein Upload über Seitenwechsel hinweg weiterläuft (F1).
- Kein Systemtest hinter einem TLS-Proxy (S6).
- Keine Screenshot-Vergleiche der Ansichten (0.5-06 zurückgestellt). Die Schriftbreite aus V1 fiel nur beim Ansehen auf.
- **Offen aus der Abnahme: Client-Bundles.** Ihre Größe ist nicht gemessen. `npm run build` lief erfolgreich, aber Next 16 gibt keine First-Load-Größen mehr aus, und `.next/` ist für Claude gesperrt. Im Code fiel keine schwere Client-Abhängigkeit auf: Markdown nutzt einen eigenen kleinen Parser (`src/domain/markdown.ts`), es gibt keine Diagramm- oder Editorbibliothek. Vorschlag: ein Prüfschritt mit `@next/bundle-analyzer` oder einem kleinen Skript, das die Größen der Client-Chunks summiert und eine Grenze prüft (Teil von 0.6-01c oder eigener Haiku-Schritt).

## Vorgeschlagene Schritte

| Vorschlag | Befunde | Inhalt | Modell |
| --- | --- | --- | --- |
| 0.6-01a | L1, L3 | Ungelesen-Zähler in SQL mit Obergrenze 99+, Neuladen im Client bündeln oder Zähler mit dem Ereignis senden, Test mit großem Rückstand | Sonnet, Plan mit Opus |
| 0.6-01b | S1 | Upload-Reservierungen je Konto begrenzen, Sitzungen ohne Fortschritt früher verfallen lassen, offene Uploads in der Verwaltung mit „Abbrechen“ | Sonnet, Plan mit Opus |
| 0.6-01c | F1 | In-App-Navigation einheitlich mit `next/link`, Browsertest für Upload über Seitenwechsel | Sonnet |
| 0.6-01d | S2 | Downloads je Konto registrieren und bei Sitzungsende, Rechteentzug und Verschieben beenden. Am besten als Teil von 0.6-03, das dieselbe Registrierung für die Download-Steuerung braucht | Sonnet, Plan mit Opus |
| 0.6-01e | L2 | Vorschaubilder serverseitig erzeugen oder Vorschaugrenze senken | Sonnet |
| 0.6-01f | S3, S5 (Ratenlimit) | Login-Grenze je Adresse über alle Nicknames, Ratenlimit für Kommentare | Sonnet |
| 0.6-01k | S4 | Nickname-Zeichenregeln mit NFKC, Eindeutigkeit vorhandener Namen prüfen | Sonnet, Plan mit Opus |
| 0.6-01l | S5 (CSP) | Content-Security-Policy für Seiten, Folgen für statisches Rendering abwägen | Sonnet, Plan mit Opus |
| 0.6-01g | V1–V5 | Pixelschrift „A“, Powered-by schmal, Titel und Begriffe, Überschriftenebenen, Nickname nach Fehlversuch behalten | Haiku (V1: Sonnet) |
| 0.6-01h | D2, W | Neutraler Skinname, Arbeitsplantitel und README-Migrationstabelle | Haiku |
| 0.6-01i | S6, S3 (Proxy) | Protokoll und Client-Adresse hinter vertrautem Proxy an einer Stelle bestimmen, TLS-Proxy-Systemtest und README, mit 0.4-08 | Sonnet, Plan mit Opus |
| 0.6-01j | D3 | Recht vor Validierung in allen Verwaltungs-APIs, generischer Test über alle Route-Handler (Origin, 403) | Sonnet |

**Empfohlene Reihenfolge:** 0.6-01a und 0.6-01b vor der nächsten Party, weil sie den Betrieb mit 60 Personen direkt betreffen. Danach 0.6-01c. 0.6-01d gehört am besten in 0.6-03, 0.6-01b lässt sich dort ebenfalls anschließen. Der Rest nach Bedarf.

**Auswahl des Nutzers (8. Dezember 2026):** die empfohlenen Vorschläge. 0.6-01a bis 0.6-01c stehen im Arbeitsplan, S2 ist als Unterpunkt in 0.6-03 eingetragen. Die übrigen Vorschläge sind nicht eingeplant.

**Entscheidung zu D1 (8. Dezember 2026):** Ein nachträglich lesbarer Raum zählt nur Nachrichten ab der Freigabe als ungelesen. Festgehalten im Produktplan unter „Lesestand“, umgesetzt in 0.6-01a.
