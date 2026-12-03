# Durchsicht v0.2 (Schritt 0.2-14)

Stand: 3. Dezember 2026, Arbeitskopie auf `main` (v0.2 mit Chat, ohne 0.2-13). Der Bericht beschreibt Befunde und Vorschläge; Anwendungscode wurde nicht geändert. Tippfehler in Oberflächentexten wurden keine gefunden.

## Vorgehen

- **Testdaten:** Entwicklungsserver auf Port 3100 mit eigenem Compose-Projekt. Befüllt nur über die echten HTTP- und Socket.IO-Einstiege: 8 Teilnehmer (davon zwei gleichnamige, einer mit langem Doppelnamen, einer deaktiviert), Gruppen „Redaktion“ (`pages.publish`), „Küche“ (`announcements.publish`) und „Orga“, 5 Seiten mit Unterseiten und Navigation, 3 Ankündigungen (eine zurückgenommen) mit Kommentaren, 4 Chaträume mit Lese- und Schreibfreigaben, 28 Nachrichten in „Allgemein“ (ältere auf gestern und vorgestern datiert, eine moderiert), zwei 1:1-Gespräche, Favoriten, LAN-Name „Northcon“. Absichtlich bösartige Inhalte: `<script>`, `javascript:`-Links und HTML in Kommentaren.
- **Screenshots:** Playwright, alle Ansichten (anonym, Teilnehmer, Redaktion, Admin) in beiden Skins bei 1280 und 390 px, jeweils ganzseitig, zusammen 140 Aufnahmen. Browserkonsole, Seitenfehler und HTTP-Status je Ansicht protokolliert. Belegbilder liegen unter [`docs/review-0.2/`](review-0.2/).
- **Abläufe:** Anmeldung aus dem Chat heraus, Sitzungsende bei offenem Chat (Admin setzt Passwort neu), Seiten und Ankündigungen als Redaktion und Küche anlegen, Rücknahme, Kommentare, Raumfreigaben, Fehlerantworten der Formular-Einstiege.
- **Lesen:** `src/domain`, `src/server` (Sitzungen, Konten, Gruppen, Inhalte, Chat, Realtime), alle Route-Handler, die Chat-Oberfläche, gemeinsame Komponenten, Migrationen V001–V014, Tests stichprobenartig je Bereich.
- **Ohne Befund:** Serverlog sauber (nur npm-Konfigurationswarnungen). Konsole nur mit den erwarteten 403/404 auf verbotenen bzw. unbekannten Adressen. Kein XSS: Skript-Tags und `javascript:`-Links bleiben in Markdown, Kommentaren und Chat Text. Rechte werden an jeder gelesenen Ressource serverseitig geprüft, Same-Origin-Prüfung an allen schreibenden Einstiegen und am WebSocket-Handshake. Indizes passen zu den Abfragen. Der Skin CS 1.6 ist in allen Ansichten konsistent.

## Fehler

### F1 · Redaktion hat keinen sichtbaren Einstieg zum Anlegen von Seiten

- **Ort:** [`src/ui/home-page.tsx:50`](../src/ui/home-page.tsx), [`src/app/page.tsx:38`](../src/app/page.tsx). Die Startseite bekommt nur `canAnnounce` und zeigt nur „Ankündigung verfassen“. Für `pages.publish` gibt es nirgends einen Knopf oder Menüeintrag zu `/pages/new`.
- **Auswirkung:** Mitglieder der Redaktion (ohne Admin) erreichen den Editor nur über die direkte Adresse. Das verletzt die Regel aus AGENTS.md („Eine Seite, die nur über ihre direkte Adresse erreichbar ist, gilt als nicht fertig“) und die Abnahme von 0.1. Die Browsertests verdecken das, weil sie Seiten über `/admin/pages/new` als Admin anlegen.
- **Vorschlag:** Auf der Startseite neben „Seiten“ einen Knopf „Seite verfassen“ für `canCreatePage(account)` zeigen, analog zur Ankündigung. Browsertest: Redaktionsmitglied legt eine Seite über diesen Knopf an.

### F2 · Ältere Seiten und zurückgenommene Ankündigungen sind für Nicht-Admins unauffindbar

- **Ort:** [`src/server/pages.ts:113`](../src/server/pages.ts) (`listRecentPages(limit = 10)`), Startseite; die Liste zurückgenommener Ankündigungen gibt es nur unter `/admin/announcements`.
- **Auswirkung:** Eine Seite, die weder in der Navigation steht noch Unterseite eines Menüeintrags ist und nicht zu den 10 neuesten gehört, ist für Teilnehmer und für ihre eigene Autorin nicht mehr erreichbar. Die Küche kann eine zurückgenommene Ankündigung nicht wieder veröffentlichen, obwohl sie das Recht hat: „Wieder veröffentlichen“ steht nur auf der Detailseite, die nach der Rücknahme nirgends mehr verlinkt ist.
- **Vorschlag:** Eine Liste „Alle Seiten“ (z. B. `/pages`) für alle Angemeldeten, mit Hinweis auf eigene Seiten. Für Mitglieder mit Ankündigungsrecht eine Liste der zurückgenommenen Ankündigungen (z. B. `/announcements?state=withdrawn` oder ein Abschnitt unter der Startseiten-Liste). Beide über einen sichtbaren Einstieg.

### F3 · Offener Chat zeigt nach Sitzungsende dauerhaft „Getrennt – neuer Versuch …“

- **Ort:** [`src/ui/chat/chat-connection.tsx:11`](../src/ui/chat/chat-connection.tsx) und `:29` (fester Neuversuch alle 5 s); Handshake-Ablehnung in `src/server/realtime/`.
- **Auswirkung:** Nach Passwort-Reset, Deaktivierung, Abmelden in einem anderen Tab oder Ablauf nach 24 h versucht der Client endlos neu zu verbinden. Es gibt keinen Hinweis, dass man sich neu anmelden muss; man kann weiter tippen, und die Sperre nennt nur einen Netzwerkgrund („Keine Verbindung. Senden ist gerade nicht möglich.“). Erst ein Klick auf einen Chat führt auf `/?login=required` mit dem unpassenden Text „Melde dich an, um dein Konto zu öffnen.“
- **Screenshot:** ![Chat nach Sitzungsende](review-0.2/chat-sitzung-beendet.png)
- **Vorschlag:** Den Grund der Handshake-Ablehnung unterscheiden (Sitzung ungültig vs. Netzwerk). Bei ungültiger Sitzung keine Neuversuche, Status „Abgemeldet – bitte neu anmelden“ mit Link zur Anmeldung samt Rücksprungziel (siehe D1). Browsertest: Admin setzt Passwort zurück, offener Chat zeigt den Hinweis.

## Denkfehler

### D1 · Anmeldung verliert das ursprüngliche Ziel

- **Ort:** [`src/app/login/route.ts:20`](../src/app/login/route.ts) leitet immer auf `/account`; `loginLocation('required')` kennt kein Ziel.
- **Auswirkung:** Wer `/chat`, eine Seite oder eine Ankündigung aufruft, landet nach der Anmeldung in „Mein Konto“ und muss das Ziel erneut suchen. Die Meldung spricht vom Konto, obwohl man den Chat öffnen wollte. Im LAN mit geteilten Links zu Seiten und Chats ist das der häufigste Weg.
- **Screenshot:** ![Anmeldung nach Aufruf von /chat](review-0.2/anmeldung-nach-chat.png)
- **Vorschlag:** Rücksprungziel als `next`-Parameter (nur relative Pfade, die mit genau einem `/` beginnen, um Open Redirects auszuschließen) durch das Login-Formular reichen; neutraler Text „Melde dich an, um fortzufahren.“

### D2 · Feste Sitzungsdauer von 24 Stunden; abgelaufene Sockets empfangen weiter

- **Ort:** [`src/server/accounts/sessions.ts:10`](../src/server/accounts/sessions.ts) (`sessionMaxAge`), Realtime-Authentifizierung nur beim Handshake.
- **Auswirkung:** Bei einer Wochenend-LAN werden alle Teilnehmer mitten in der Veranstaltung abgemeldet, ungefähr zur selben Uhrzeit, zu der sie sich am Vortag angemeldet haben. Gleichzeitig empfängt eine Socket-Verbindung, deren Sitzung abgelaufen ist, weiter Live-Nachrichten, bis sie sendet, einem Chat beitritt oder neu berechnet wird; `readSession` wird nur bei `chat:send`, `chat:join` und `refreshChatChannels` geprüft. Bei Widerruf (Logout, Reset, Deaktivierung) greift `closeSession`/`closeAccount`, beim Ablauf nicht.
- **Vorschlag:** Gleitende Verlängerung (z. B. Ablauf 24 h nach letzter Nutzung, höchstens einmal pro Stunde geschrieben) oder eine längere, über die Veranstaltung reichende Dauer; Entscheidung im Produktplan festhalten. Socket beim Ablauf schließen (Timer auf `expires_at` beim Handshake) und dann F3 anzeigen. Nebenbei: Abgelaufene Sitzungen werden nie gelöscht (`DELETE FROM sessions` nur bei Abmelden, Passwortwechsel und Konto-Aktionen), die Tabelle wächst mit jeder Anmeldung; beim Anmelden oder periodisch abgelaufene Zeilen entfernen.

### D3 · Rechteübersicht behauptet Vollständigkeit, zeigt aber keine Raumfreigaben

- **Ort:** [`src/ui/admin/permissions-matrix.tsx:62`](../src/ui/admin/permissions-matrix.tsx), README Abschnitt Verwaltung („sie ist die einzige Stelle, an der Freigaben geändert werden“).
- **Auswirkung:** Raumfreigaben werden unter „Chaträume“ geändert. Weder die Übersicht noch die Gruppenansicht zeigt, welche Räume eine Gruppe lesen oder beschreiben darf. Der Produktplan verlangt eine „Übersicht, welche Gruppe welches Recht hat“; mit v0.3 kommen Kategorie-Freigaben hinzu, und das Problem wächst.
- **Screenshot:** ![Rechteübersicht ohne Räume](review-0.2/rechte-uebersicht.png)
- **Vorschlag:** Satz korrigieren („globale Rechte“). In der Übersicht oder in der Gruppenansicht einen Abschnitt „Chaträume“ mit Lesen/Schreiben je Gruppe (nur lesend, mit Link zur Raumverwaltung oder dort schaltbar). Die Form gleich so wählen, dass v0.3-Kategorien hineinpassen.

### D4 · Link- und Längenregeln sind doppelt und uneinheitlich

- **Ort:** `linkify` in [`src/domain/chat-messages.ts:40`](../src/domain/chat-messages.ts) und `splitCommentLinks` in [`src/domain/comments.ts:31`](../src/domain/comments.ts); Markdown-Parser `src/domain/markdown.ts`. Ebenso doppelt: `messageLength`/`commentLength`, ID-Prüfungen (`isChatId`, `isContentId`, Regex `/^\d{1,18}$/` in Routen), ID-Vergleich (`compareIds` vs. `BigInt`).
- **Auswirkung:** Chat und Kommentare behandeln Satzzeichen am URL-Ende unterschiedlich (`»«‘`, `URL.canParse`). Markdown in Seiten und Ankündigungen verlinkt nackte Adressen gar nicht, Chat und Kommentare schon: dieselbe Adresse ist an einer Stelle klickbar, an der anderen nicht.
- **Screenshot:** ![Nackte URL in einer Ankündigung bleibt Text](review-0.2/ankuendigung-links.png)
- **Vorschlag:** Eine gemeinsame Domänenfunktion `splitLinks(text)` mit Tests für Satzzeichen, Klammern und Umlaute; Markdown nutzt sie für Textknoten. Gemeinsame `isEntityId` und Zeichenzählung (`\r\n` als ein Zeichen) in `src/domain`.

### D5 · Startseite: Auszüge schneiden mitten im Wort, veralteter Text, Lücke im Layout

- **Ort:** `left(body, ${excerptLength})` in [`src/server/pages.ts:115`](../src/server/pages.ts) und [`src/server/announcements.ts:58`](../src/server/announcements.ts) (Startseite; ebenso Zeile 46 für die Detailansicht); [`src/ui/home-page.tsx:28`](../src/ui/home-page.tsx).
- **Auswirkung:** Auszüge enden mit „Fra“ oder „bitte rech“ ohne Auslassungszeichen und können Markdown-Syntax halbieren (offenes `**`, halber Link). Der Begrüßungstext „Hinweise und Neuigkeiten findest du künftig hier auf der Startseite.“ stammt aus v0.1, obwohl die Ankündigungen inzwischen direkt darunter stehen. Das zweispaltige Raster lässt vor „Seiten“ eine große Lücke.
- **Screenshot:** ![Startseite](review-0.2/home-startseite.png)
- **Vorschlag:** Auszug aus dem Markdown-Baum als Klartext bilden und an einer Wortgrenze mit „…“ kürzen (Domänenfunktion mit Tests). Begrüßungstext ersetzen oder entfernen. Layout so, dass die Spalten oben bündig beginnen.

### D6 · Uneinheitliche Fehlerantworten und duplizierter Rahmen der Route-Handler

- **Ort:** Rohtext-Antworten in [`src/app/admin/api/pages/[id]/route.ts`](../src/app/admin/api/pages/[id]/route.ts), [`src/app/admin/api/announcements/[id]/route.ts`](../src/app/admin/api/announcements/[id]/route.ts), [`src/app/announcements/[id]/withdraw/route.ts`](../src/app/announcements/[id]/withdraw/route.ts), [`src/app/admin/api/party-name/route.ts`](../src/app/admin/api/party-name/route.ts); daneben JSON-Antworten in den übrigen Einstiegen.
- **Auswirkung:** Reproduziert: `POST /admin/api/pages/999` liefert `404 text/plain` „Die Seite existiert nicht.“ Wird ein solches Formular ohne JavaScript oder bei einem Fehler abgeschickt, sieht der Nutzer eine ungestylte Textseite ohne Navigation. Der Ablauf Same-Origin → Sitzung → 503/401 → `try/catch` steht in etwa 15 Routen in drei bis vier Varianten (`fail()`, `withCommentAccount`, `withAccount` in `chat/history-http`, nackte `Response`). Neue Features in v0.3 kopieren sonst eine zufällige Variante.
- **Vorschlag:** Ein gemeinsamer Helfer in `src/app/` (z. B. `withSignedInAccount(request, handler)`), der die Prüfungen bündelt und Fehler einheitlich als JSON `{ error }` zurückgibt; Formular-Einstiege leiten bei Fehlern mit Meldung zurück. Referenz in CLAUDE.md um den Helfer ergänzen.

### D7 · Editor für Mitglieder: Adresse nach dem Speichern, schmale Spalte

- **Ort:** [`src/ui/content-editor.tsx`](../src/ui/content-editor.tsx), Seiten `/pages/new` und `/announcements/new`.
- **Auswirkung:** Nach dem ersten Speichern bleibt die Adresse `/…/new` und die Überschrift lautet weiter „neu“ (`content ? editTitle : newTitle`, Zeile 123); weitere Speichervorgänge aktualisieren zwar denselben Beitrag, aber ein Neuladen öffnet ein leeres Formular, und ein Lesezeichen führt nicht zum Beitrag zurück. Außerhalb der Verwaltung ist der Editor etwa ein Drittel so breit wie in der Verwaltung, die Vorschau entsprechend gedrängt.
- **Screenshot:** ![Editor für Teilnehmer](review-0.2/editor-teilnehmer.png)
- **Vorschlag:** Nach dem Anlegen per `router.replace` auf `/…/<id>/edit` wechseln. Editor in beiden Kontexten mit derselben Breite.

### D8 · README nennt veraltete Löschsperren

- **Ort:** README, Abschnitt Verwaltung: „Gelöscht werden nur Konten ohne eigene Inhalte (heute Seiten, Ankündigungen und Kommentare)“.
- **Auswirkung:** Chatnachrichten und 1:1-Gespräche verhindern das Löschen ebenfalls (im Code und weiter unten in der README korrekt). Wer nur diesen Satz liest, erwartet ein Löschen, das dann scheitert.
- **Vorschlag:** Aufzählung um Chatnachrichten und Gespräche ergänzen; am besten die Liste aus einer Stelle ableiten.

## Verbesserungen

### V1 · Missbrauchsschutz und Sicherheitsheader

- **Ort:** `src/app/login/route.ts`, `src/server/chat/`, `next.config.mjs`.
- **Auswirkung:** Die Anmeldung hat keine Drosselung; im LAN kann jeder Teilnehmer Admin-Passwörter durchprobieren. Beim Login gibt es keine Längengrenze für das Passwort, scrypt rechnet also auch mit sehr großen Eingaben. Der Chat hat keine Flutbegrenzung. Es fehlen `X-Frame-Options`/CSP `frame-ancestors` und `X-Content-Type-Options: nosniff`, dafür wird `X-Powered-By` gesendet (SameSite=Lax mildert Framing). Nicknames erlauben Verwechslungen wie „Admin2“ oder griechische Buchstaben, und der Chat kennzeichnet Admins nicht.
- **Vorschlag:** Prozessweite Drosselung pro Nickname und Adresse (genau ein Webprozess ist ohnehin Voraussetzung), Passwortlänge am Einstieg auf 128 begrenzen, Sendelimit pro Konto im Chat, Header in `next.config.mjs`, `poweredByHeader: false`. Admin-Kennzeichen im Chat erwägen.

### V2 · Neuberechnung der Chatverteiler skaliert schlecht

- **Ort:** [`src/server/realtime/refresh.ts:11`](../src/server/realtime/refresh.ts) und `:24`.
- **Auswirkung:** `refreshChatChannels('all')` ruft je Verbindung `readSession` und `listReadableChats` auf. Bei 100 Teilnehmern mit je ein bis zwei Tabs sind das bei jeder Raumänderung einige hundert Abfragen, bevor der Admin eine Antwort erhält. Jedes `chat:rooms` lässt außerdem alle Clients die komplette Liste neu laden.
- **Vorschlag:** Räume mit Freigaben einmal laden und je Konto in reinem TypeScript filtern (die Regel liegt bereits in `src/domain/chat-permissions.ts`); Sitzungen in einer Abfrage prüfen. Test mit vielen Verbindungen und zählbaren Abfragen.

### V3 · Schmale Ansichten der Verwaltung und Kopfzeile

- **Ort:** `src/ui/admin/` (Tabellen), [`src/ui/components/site-shell.tsx`](../src/ui/components/site-shell.tsx), `src/ui/skins/base.css`.
- **Auswirkung:** Bei 390 px laufen die Verwaltungstabellen horizontal über, die Aktionsspalte liegt außerhalb des Bildschirms, Teilnehmerzeilen werden sehr hoch. Bei 1280 px brechen die Aktions-Icons der Teilnehmer in zwei Reihen um. Abgemeldet kürzt die Kopfzeile den LAN-Namen auf „Nort…“ und zeigt einen „Menü“-Knopf mit nur einem Eintrag.
- **Screenshots:** ![Teilnehmer schmal](review-0.2/teilnehmer-schmal.png) ![Teilnehmer breit](review-0.2/teilnehmer-tabelle.png) ![Kopfzeile abgemeldet](review-0.2/kopfzeile-schmal-abgemeldet.png)
- **Vorschlag:** Tabellen unter 800 px als Kartenliste mit Aktionsmenü; Aktionen bei breiter Ansicht in einem „Mehr“-Menü bündeln. Ohne Navigationseinträge keinen „Menü“-Knopf zeigen und dem LAN-Namen den Platz geben.

### V4 · Uneinheitliche Darstellung und Begriffe

- **Zeitformate:** Kommentare relativ („vor 2 Min.“, beim Rendern eingefroren), Chat Uhrzeit/„Gestern“/Datum, Seiten „am 3. Dezember 2026“, Verwaltung „03.12.2026, 20:17“. Vorschlag: eine Formatierfunktion je Zweck in `src/domain` oder `src/ui`, relative Zeiten aktualisieren oder durch absolute ersetzen.
- **Screenshots:** Ankündigung mit „Veröffentlicht am 3. Dezember 2026 um 20:17“ neben Kommentaren mit „gerade eben“ (zeigt zugleich D4: die nackte Adresse im Text bleibt Text, im Kommentar ist sie ein Link); Chatliste mit „20:17“ und „29.10.25“. ![Zeitformate bei Ankündigung und Kommentaren](review-0.2/zeitformat-kommentare.png) ![Zeitformate im Chat](review-0.2/zeitformat-chat.png)
- **Begriffe:** „Nutzer hinzufügen“ ([`src/ui/admin/groups-view.tsx:175`](../src/ui/admin/groups-view.tsx)) neben „Teilnehmer“ und „Mitglieder“. Vorschlag: „Mitglieder hinzufügen“.
- **Seitentitel:** Jede Chatansicht heißt im Browser „Chat“ statt nach Raum oder Gesprächspartner; mehrere Tabs sind nicht unterscheidbar.
- **Ablehnungsgrund:** Eine abgewiesene Nachricht zeigt nur „Nicht gesendet“, auch wenn das Schreibrecht fehlt oder der Text zu lang ist.

### V5 · Technische Aufräumarbeiten

- Socket-Verteiler `direct:<id>` werden betreten, aber nie bespielt (1:1-Nachrichten laufen über Konto-Verteiler). Entfernen oder nutzen; die Tests aus 0.2-04 verweisen darauf.
- Hauptnavigation verwendet `<a>` statt `next/link` und lädt bei jedem Wechsel die ganze Seite neu.
- `src/ui/skins/base.css` hat 2138 Zeilen; nach Feature aufteilen (Shell, Formulare, Verwaltung, Inhalte, Chat).
- Fremdschlüssel `chat_favorites.room_id`/`conversation_id` ohne Index (geringe Datenmenge, niedrige Priorität).
- Zeitzone `Europe/Berlin` fest verdrahtet (für den Einsatzzweck vertretbar, als Konstante an einer Stelle halten).
- Größte Client-Chunks 229, 164 und 112 KB unkomprimiert: unauffällig.

## Testlücken

- Kein Browsertest legt eine Seite als Redaktionsmitglied über einen sichtbaren Einstieg an (verdeckt F1).
- Kein Test für die Chat-Oberfläche nach Sitzungsende und keiner für eine Socket-Verbindung mit abgelaufener Sitzung (F3, D2).
- Kein Test für das Rücksprungziel nach der Anmeldung (D1).
- Kein Test für Auszüge auf der Startseite (Wortgrenze, Markdown) und keiner für Sicherheitsheader.
- Kein Test, der eine Seite außerhalb der 10 neuesten und außerhalb der Navigation sucht (F2).

## Vorgeschlagene Schritte

| Vorschlag | Befunde | Inhalt | Modell |
| --- | --- | --- | --- |
| 0.2-14a | F1, F2 | Einstiege für Redaktion und Küche: „Seite verfassen“, Liste aller Seiten, zurückgenommene Ankündigungen für Berechtigte; Browsertests über den Klickweg | Sonnet |
| 0.2-14b | F3, D1, D2 | Sitzungsende im Chat, Rücksprungziel nach der Anmeldung, Sitzungsdauer festlegen (Produktplan), Socket bei Ablauf schließen, abgelaufene Sitzungen löschen | Sonnet, Plan mit Opus |
| 0.2-14c | D6 | Gemeinsamer Rahmen für Route-Handler und einheitliche Fehlerantworten, als Referenz für v0.3 | Sonnet, Plan mit Opus |
| 0.2-14d | D3 | Rechteübersicht um Raumfreigaben erweitern, Text korrigieren, Form für v0.3-Kategorien vorbereiten | Sonnet |
| 0.2-14e | D4 | Gemeinsame Link-, Längen- und ID-Regeln in `src/domain`, Autolink im Markdown | Sonnet |
| 0.2-14f | D5 | Startseite: Klartext-Auszüge an Wortgrenzen, Begrüßungstext, Layout | Sonnet |
| 0.2-14g | V1 | Login-Drosselung, Passwortlänge, Chat-Sendelimit, Sicherheitsheader | Sonnet |
| 0.2-14h | V2 | Neuberechnung der Chatverteiler mit wenigen Abfragen | Sonnet |
| 0.2-14i | V3 | Verwaltung und Kopfzeile in schmalen Ansichten | Sonnet |
| 0.2-14j | D7, V4 | Editor-Adresse und -Breite, gemeinsame Zeitformate, Ablehnungsgrund im Chat | Sonnet |
| 0.2-14k | D8, V4 | README-Löschsperren, Begriff „Mitglieder hinzufügen“, Seitentitel im Chat | Haiku |
| 0.2-14l | V5 | `direct:`-Verteiler entfernen (berührt Realtime-Rechte und Tests aus 0.2-04), `base.css` nach Feature aufteilen | Sonnet |
| 0.2-14m | V5 | `next/link` in der Hauptnavigation, Index für Favoriten | Haiku |

Empfohlene Reihenfolge vor v0.3: 14a und 14b zuerst (sichtbare Fehler im Betrieb), dann 14c, weil v0.3 neue Einstiege hinzufügt und sonst eine der vorhandenen Varianten kopiert, danach 14d vor 0.3-05, damit Kategorie-Freigaben in dieselbe Übersicht passen.
