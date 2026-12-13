# Audit-Bericht Leetnet

Stand: 13.12.2026, Commit `3605cb0` (Branch `main`, sauberer Arbeitsbaum). Reines Audit: Es wurde kein Quellcode geändert. Reproduktionstests lagen im nicht versionierten Ordner `audit/` (Beschreibung in `audit/README.md`). Die Umsetzung steht im Arbeitsplan unter „Härtung nach dem Audit“ (0.8-18 bis 0.8-25) und unter AUD-01 bis AUD-04.

## 1. Zusammenfassung

Leetnet ist für ein Hobby- bzw. Kleinprojekt ungewöhnlich sauber: strikte Typen, durchgängige serverseitige Rechteprüfung, transaktionale Schreibvorgänge mit PostgreSQL-Constraints, kein `dangerouslySetInnerHTML`, ein umfangreicher Harness und alle Prüfungen grün. Die Schwächen liegen nicht in der Rechteprüfung, sondern in der **Verfügbarkeit des einen Webprozesses** und im **Bedrohungsmodell „feindliche Teilnehmer im selben LAN“**.

Die drei wichtigsten Risiken:

1. **A-01 (hoch):** Jeder Client im LAN kann ohne Konto einen beliebig großen Request-Body an `POST /login` schicken, der vollständig in den Speicher gelesen wird (200 MB → +636 MB RSS). Wenige solcher Anfragen können den einzigen Prozess oder den Host aus dem Speicher drängen.
2. **A-02 (mittel):** Die Login-Sperre zählt je Adresse *und* Nickname. Mit immer neuen Nicknames ist sie wirkungslos, und jeder Versuch kostet einen vollen scrypt-Lauf im libuv-Threadpool (gültige Anmeldung 183 ms → 1751 ms unter Last).
3. **A-06 (mittel):** Nicknames dürfen Bidi-Steuerzeichen und Homoglyphen enthalten. Ein Teilnehmer erscheint dadurch in Chatliste und Personenauswahl als zweiter „Admin“ (im Browser bestätigt).

Build und Tests: `npm run check` (451 Unit-Tests), Integrations- (223/223), Browser- (103/103) und Systemtests (12/12) sowie das Leistungsbudget `check:perf` bestehen. `npm audit` war nicht ausführbar (abgelaufenes Registry-Token).

## 2. Status-Check

Umgebung: Linux 6.8, Node 24.14.0, npm 11.9.0, Docker 29.10 mit Compose v5.8, 12 Kerne, 31 GB RAM. Die Ausgaben sind gekürzt.

| Prüfung | Befehl | Ergebnis |
| --- | --- | --- |
| Abhängigkeiten | vorhandenes `node_modules`, Lockfile mit exakt gepinnten Versionen | Installiert. `npm ci` lief im Docker-Build der Systemtests erfolgreich. |
| Lint, Stilregeln, toter Code, Harness | `npm run check:harness` | bestanden, Harness 8/8 |
| Typen | `npm run typecheck` | bestanden (`strict`, `noUncheckedIndexedAccess`) |
| Architekturgrenzen | `npm run check:architecture` | `no dependency violations found (543 modules, 2679 dependencies cruised)` |
| Unit-Tests | `npm run test:unit` | 451/451 bestanden, 16,5 s für `npm run check` gesamt |
| Integrationstests | `npm run test:integration` | `tests 223, pass 223, fail 0`, 2 min 6 s |
| Browsertests (Chromium) | `npm run test:browser` | `tests 103, pass 103, fail 0`, 2 min 16 s |
| Systemtests (Compose, Offline-Installation, Backup, Migrationen) | `npm run test:system` | `tests 12, pass 12, fail 0`, 5 min 43 s, darunter „The offline release installs, backs up, restores and updates on a fresh computer without internet.“ |
| Leistungsbudget (große Datenbank, Seiten, Einstiege, Chatzustellung bei 60 Socket.IO-Clients) | `npm run check:perf` | `check:perf passed after 1 run(s).`, 2 min 47 s |
| Produktionsbuild | `next build` + `scripts/build-server.mjs` | Erfolgreich als isolierte Kopie unter `.cache/leetnet-test-build/` (Testrunner) und im Docker-Image der Systemtests. `npm run build` wurde nicht im Projektordner ausgeführt, um dein `.next/` nicht zu überschreiben. |
| Bekannte Schwachstellen | `npm audit` | **Nicht prüfbar:** `401 Token failed verification: expired` (abgelaufenes Registry-Token in deiner npm-Konfiguration). |
| Unit-Abdeckung | `node --import tsx --test --experimental-test-coverage tests/unit/…` | 93,3 % Zeilen, 93,7 % Zweige, 91,9 % Funktionen über die 152 Dateien, die Unit-Tests laden. Servercode läuft nur in Integrationstests in einem eigenen Prozess und wurde nicht gemessen. |
| Manueller Rundgang | `node audit/run-audit.mjs audit/smoke-server.test.ts` und Browser | Startseite, Anmeldung, Chat „Allgemein“ mit Live-Verbindung („Verbunden“), Senden einer Nachricht und Personenauswahl funktionieren. |
| Routen-Matrix | `node audit/run-audit.mjs audit/route-matrix.test.ts` | `58 route files, 63 method handlers checked, 0 problems` |

Die Systemtests decken den Compose-Start, Offline-Betrieb ohne externe Browseranfragen, Neustart, Rechteentzug in der Dateiablage, fehlerhafte Migrationen und Backup/Restore ab. Nicht geprüft werden konnten LAN-Abnahmen mit einem zweiten Rechner, eine echte Funk- oder Switch-Umgebung und ein echter TS3-Server.

## 3. Befunde

Sortiert nach Schweregrad. Die IDs A-01 bis A-08 entsprechen den Reproduktionstests in `audit/`. „Belegt“ heißt: durch einen Test oder eine Messung reproduziert. „Code“ heißt: durch Lesen des Codes eindeutig, aber nicht ausgeführt. „Vermutung“ ist als solche markiert.

**Bereits bekannt:** A-02, A-06, A-10 und A-11 sowie ein generischer Test über alle Route-Handler standen schon als zurückgestellte Punkte S3, S4, S6, S5 und D3 im Arbeitsplan-Eintrag REV-01 (Durchsicht 0.6). Das Audit bestätigt sie mit Messwerten. Umgesetzt werden alle Befunde jetzt über die Arbeitsplan-Schritte 0.8-18 bis 0.8-25 und die zurückgestellten Einträge AUD-01 bis AUD-04.

| ID | Schweregrad | Bereich | Kurzbeschreibung | Nachweis |
| --- | --- | --- | --- | --- |
| A-01 | hoch | Sicherheit/Verfügbarkeit | Unbegrenzte Request-Bodys vor jeder Anmeldung | belegt |
| A-02 | mittel | Sicherheit/Verfügbarkeit | Login-Drosselung mit neuen Nicknames umgehbar, scrypt ohne Obergrenze | belegt |
| A-06 | mittel | Sicherheit | Nicknames mit Bidi-Steuerzeichen und Homoglyphen („zweiter Admin“) | belegt |
| A-03 | mittel | Verfügbarkeit/Performance | Quadratischer Markdown-Parser, über Benachrichtigungen vervielfacht | belegt |
| A-07 | mittel | Sicherheit/Betrieb | Klartext-HTTP im geteilten Party-Netz | Code |
| A-09 | mittel | Betrieb/DX | CI nur beim Release-Tag, ohne Browsertests | Code |
| A-08 | niedrig | Sicherheit | Passwortänderung ohne Drosselung | belegt |
| A-04 | niedrig | Verfügbarkeit | Beliebig viele Socket.IO-Verbindungen je Sitzung | belegt |
| A-10 | niedrig | Betrieb | Hinter Reverse Proxy Aussperrung des Admins möglich | Code |
| A-11 | niedrig | Härtung | CSP nur für Frames | Code |
| A-12 | niedrig | Betrieb | Entwicklungsmodus als Standard des Server-Einstiegs | Code |
| A-13 | niedrig | Skalierung | Jede Chatnachricht löst Abrufe bei allen Lesern aus | Vermutung |
| A-14 | Hinweis | Code-Qualität | Transaktionen teils von Hand | Code |
| A-15 | Hinweis | Konsistenz | Reste von „LANtern“ (bewusste Kompatibilität) | Code |
| A-16 | Hinweis | Betrieb | Keine Healthchecks, Limits und Admin-Protokolle | Code |
| A-17 | Hinweis | Konsistenz | Deutsche Programmausgaben in `scripts/start.sh` | Code |

### A-01 · hoch · Sicherheit/Verfügbarkeit · Unbegrenzte Request-Bodys vor jeder Anmeldung

- **Ort:** [`src/app/login/route.ts:15`](src/app/login/route.ts), [`src/app/language/route.ts:15`](src/app/language/route.ts), allgemein [`src/app/route-http.ts:22`](src/app/route-http.ts) (`readForm`) und [`src/server/main.ts:25`](src/server/main.ts) (kein Größenlimit im HTTP-Server). Der Proxy, der Bodys deckeln würde, wird für Anfragen mit `Content-Type` bewusst übersprungen ([`src/proxy.ts:15`](src/proxy.ts)).
- **Beschreibung:** `request.formData()` liest den ganzen Body in den Speicher, bevor irgendetwas geprüft wird. Die Herkunftsprüfung hilft nicht, denn ein Skript setzt `Origin` frei. Bei angemeldeten Einstiegen gilt dasselbe, dort braucht es nur ein Konto.
- **Auswirkung:** Ein beliebiges Gerät im LAN kann ohne Konto den einzigen Webprozess (Chat, Dateien, alles) in den Speichermangel treiben. `compose.yaml` setzt kein Speicherlimit, also trifft es im Zweifel den ganzen Host.
- **Beleg:** belegt. `audit/unauthenticated-load.test.ts`: `body 200 MB -> status 303 /?login=invalid-credentials#login, RSS before 130 MB, peak 766 MB, took 1104 ms`. Dass mehrere parallele Anfragen von 1 GB den Prozess beenden, ist eine **Vermutung** (hochgerechnet, nicht ausgeführt, um den Prüfrechner nicht zu gefährden).
- **Vorschlag:** Im Server-Einstieg (`main.ts`) vor `handle()` `Content-Length` prüfen und den Body-Stream begrenzen, etwa 1 MB für alle Anfragen außer `PATCH /files/uploads/*` und 64 KB für `/login` und `/language`. Überschreitung mit 413 beantworten und die Verbindung schließen. Zusätzlich `mem_limit` für `web` in `compose.yaml` und `server.requestTimeout` bewusst setzen.

### A-02 · mittel · Sicherheit/Verfügbarkeit · Login-Drosselung mit neuen Nicknames umgehbar, scrypt ohne Obergrenze

- **Ort:** [`src/server/accounts/sessions.ts:62-65`](src/server/accounts/sessions.ts), [`src/domain/rate-limit.ts:6`](src/domain/rate-limit.ts), [`src/server/accounts/password.ts:6`](src/server/accounts/password.ts).
- **Beschreibung:** Der Zähler ist `login:<Adresse>:<Konto oder Name>`. Es gibt keine Grenze je Adresse über alle Namen. Jeder Versuch läuft durch scrypt (N=2^15, r=8, p=3, auf dem Prüfrechner 171 ms, 32 MiB). scrypt nutzt den libuv-Threadpool mit vier Threads, den auch Dateisystemzugriffe für Up- und Downloads verwenden.
- **Auswirkung:** Ein Client ohne Konto hält den Threadpool dauerhaft voll. Anmeldungen werden für alle langsam, Dateiübertragungen vermutlich ebenso. Passwortraten über viele Konten (je Konto 5 Versuche je 5 Minuten und Adresse) wird nicht zusätzlich begrenzt.
- **Beleg:** belegt. `30 attempts from one address with different nicknames: 0 throttled`, `valid login alone 183 ms, during 48 parallel failed logins 1751 ms`. Die Wirkung auf Dateiübertragungen ist **Vermutung** (gleicher Threadpool, nicht gemessen).
- **Vorschlag:** Zusätzlicher Zähler je Adresse über alle Namen (etwa 20 Versuche je Minute) und eine Semaphore, die gleichzeitige Passwortprüfungen auf 2 begrenzt, damit Threads für Datei-I/O frei bleiben. Optional `UV_THREADPOOL_SIZE` im Image erhöhen.

### A-06 · mittel · Sicherheit (Social Engineering) · Nicknames mit Bidi-Steuerzeichen und Homoglyphen

- **Ort:** [`src/domain/credentials.ts:10`](src/domain/credentials.ts) (verbietet nur `\p{Cc}`), ebenso [`src/domain/participant-name.ts:9`](src/domain/participant-name.ts). Die Oberfläche isoliert Namen nicht (`<bdi>` oder `unicode-bidi: isolate` kommen nicht vor).
- **Beschreibung:** Teilnehmer dürfen ihren Nickname selbst ändern (`POST /account/nickname`). `U+202E` (Right-to-Left Override) plus `nimdA` wird als „Admin“ dargestellt, `Аdmin` mit kyrillischem А sieht identisch aus. Unsichtbare Zeichen wie `U+200D` fängt die ICU-Kollation dagegen richtig als Dublette ab.
- **Auswirkung:** Auf einer LAN-Party kann sich jemand als Orga ausgeben, etwa in Direktnachrichten. Ein nicht beendetes RLO kann zusätzlich nachfolgenden Text derselben Zeile umdrehen.
- **Beleg:** belegt. `audit/nickname-spoofing.test.ts`: `{"bidi override":200,"homoglyph":200,"zero width":409}`. Im Browser zeigt „Neuer Chat“ zwei Einträge „Admin“, die sich nur in Klarname und Initialen unterscheiden.
- **Vorschlag:** In `normalizeNickname` und `normalizePersonName` zusätzlich `\p{Cf}` (Bidi- und Formatzeichen) ablehnen und Namen per NFKC normalisieren. Für geschützte Namen wie „Admin“ ein Confusable-Skelett nach UTS #39 vergleichen. In der UI Namen in `<bdi>` rendern und die Admin-Rolle in Chat und Personenauswahl sichtbar kennzeichnen.

### A-03 · mittel · Verfügbarkeit/Performance · Quadratischer Markdown-Parser, über Benachrichtigungen vervielfacht

- **Ort:** [`src/domain/markdown.ts:123-124`](src/domain/markdown.ts) (je `[` ein `text.slice(index)` plus Regex bis zum Ende), [`src/server/notifications.ts:123-125`](src/server/notifications.ts) und [`src/server/content.ts:12`](src/server/content.ts) (`excerptOf` parst den ganzen Text bei jedem Abruf).
- **Beschreibung:** Ein Text aus 20 000 `[` braucht lokal 588 ms zum Parsen (andere Muster 1 bis 60 ms). Die Glocke parst den vollständigen Körper jeder angezeigten Ankündigung bei jedem `GET /notifications`. Nach dem Veröffentlichen schickt der Server `notifications:changed` an alle Clients, die daraufhin gleichzeitig nachladen.
- **Auswirkung:** Wer Ankündigungen oder Seiten veröffentlichen darf, kann (absichtlich oder durch eingefügten Text) die Ereignisschleife des einen Prozesses für alle Teilnehmer sekundenlang blockieren. Bei 100 Clients ergibt die Hochrechnung rund 13 s Stillstand je Veröffentlichung (**Vermutung**, linear hochgerechnet).
- **Beleg:** belegt. `audit/authenticated-load.test.ts`: `20 parallel GET /notifications: normal 79 ms, with crafted announcement 2714 ms`. Voraussetzung ist das Recht `announcements.publish` oder `pages.publish`.
- **Vorschlag:** Link-Erkennung mit Sticky-Regex (`/…/y` und `lastIndex`) statt `slice`, damit der Parser linear bleibt. Den Auszug beim Speichern berechnen oder vor dem Parsen auf etwa 2 000 Zeichen kürzen. Ein Unit-Test mit Worst-Case-Eingaben und Zeitgrenze sichert das ab.

### A-07 · mittel · Sicherheit/Betrieb · Klartext-HTTP im geteilten Party-Netz

- **Ort:** [`README.md:97`](README.md) („plain HTTP, which is fine inside a LAN“), [`src/app/auth-http.ts:29`](src/app/auth-http.ts) (`secure` nur bei HTTPS), [`compose.yaml:77-78`](compose.yaml).
- **Beschreibung:** Leetnet spricht nur HTTP. Passwörter beim Login und das Sitzungs-Cookie gehen im Klartext über ein Netz, in dem alle Teilnehmer im selben Segment sitzen. ARP-Spoofing oder ein offenes WLAN sind auf LAN-Partys realistisch.
- **Auswirkung:** Mitlesen von Passwörtern und Übernahme von Sitzungen, auch des Admin-Kontos. Mit einer übernommenen Sitzung lässt sich zudem das Passwort raten (A-08).
- **Beleg:** Code und Dokumentation. Kein Mitschnitt durchgeführt (kein Zweitrechner).
- **Vorschlag:** Die Aussage im README relativieren und eine fertige HTTPS-Variante anbieten (zum Beispiel optionaler Caddy- oder nginx-Dienst in Compose mit lokal erzeugtem Zertifikat), mindestens für Admin-Anmeldungen. Ob das gewollt ist, ist eine offene Frage (Abschnitt 6).

### A-09 · mittel · Betrieb/DX · CI läuft nur beim Release-Tag, ohne Browsertests

- **Ort:** [`.github/workflows/release.yml`](.github/workflows/release.yml) (einziger Workflow, `on: push: tags`).
- **Beschreibung:** Push und Pull Requests werden nicht automatisch geprüft. Der Release-Lauf führt `check`, Integrations- und Systemtests aus, aber weder `test:browser` noch `check:perf`. Die Actions sind per Tag (`@v4`) statt per Commit-SHA gepinnt, und `contents: write` sowie `packages: write` gelten für den ganzen Job einschließlich `npm ci` und Tests.
- **Auswirkung:** Regressionen fallen nur auf, wenn lokal diszipliniert geprüft wird. Ein kompromittiertes npm-Paket hätte während der Tests ein schreibberechtigtes Token.
- **Beleg:** Code.
- **Vorschlag:** Ein Workflow für Push und PR mit `npm run check` und `test:integration`, Browsertests mindestens vor dem Release. Rechte auf den Veröffentlichungsschritt beschränken (zweiter Job mit `needs:`) und Actions per SHA pinnen.

### A-08 · niedrig · Sicherheit · Passwortänderung ohne Drosselung

- **Ort:** [`src/server/accounts/settings.ts:87-96`](src/server/accounts/settings.ts).
- **Beschreibung:** Die Prüfung des aktuellen Passworts hat keinen Zähler, und `currentPassword` hat keine Längengrenze (beim Login 128 Zeichen).
- **Auswirkung:** Wer eine Sitzung übernommen hat (A-07), kann das Passwort ohne Login-Sperre raten, etwa um es woanders wiederzuverwenden. Jeder Versuch kostet scrypt (vgl. A-02).
- **Beleg:** belegt. `audit/password-change-guessing.test.ts`: `20 wrong guesses -> 403, then the right one -> 200`.
- **Vorschlag:** Denselben Zähler wie beim Login je Konto verwenden und `currentPassword` auf `maximumPasswordLength` begrenzen.

### A-04 · niedrig · Verfügbarkeit · Beliebig viele Socket.IO-Verbindungen je Sitzung

- **Ort:** [`src/server/realtime/socket-server.ts:126-141`](src/server/realtime/socket-server.ts).
- **Beschreibung:** Es gibt keine Obergrenze je Sitzung, Konto oder Adresse. Jede Verbindung kostet beim Aufbau Datenbankabfragen und bei Rechteänderungen Arbeit in `refreshRoomChannels('all')`.
- **Auswirkung:** Ein angemeldeter Teilnehmer kann Speicher und Arbeit des Prozesses aufblähen. Ohne Anmeldung werden Verbindungen billig abgewiesen.
- **Beleg:** belegt. `300 of 300 connections of one session accepted`.
- **Vorschlag:** In der Middleware je Sitzung höchstens etwa 10 Verbindungen zulassen (Zähler über `sessionChannel`), weitere mit `too-many` ablehnen.

### A-10 · niedrig · Betrieb · Hinter einem Reverse Proxy sperrt ein Angreifer den Admin für alle aus

- **Ort:** [`docs/architecture.md:183`](docs/architecture.md), [`src/server/main.ts:26`](src/server/main.ts).
- **Beschreibung:** Die Client-Adresse ist bewusst die der TCP-Verbindung. Hinter einem Proxy teilen sich alle Clients eine Adresse, und fünf Fehlversuche für „Admin“ sperren dann alle für fünf Minuten.
- **Auswirkung:** Gerade die in A-07 empfohlene HTTPS-Variante würde die Login-Sperre in eine Aussperrmöglichkeit verwandeln.
- **Beleg:** Code und Dokumentation.
- **Vorschlag:** Eine Option für vertrauenswürdige Proxy-Adressen (`LEETNET_TRUSTED_PROXY`), bei der `X-Forwarded-For` nur von dort gilt.

### A-11 · niedrig · Sicherheit (Härtung) · Content-Security-Policy nur für Frames

- **Ort:** [`next.config.mjs:2-6`](next.config.mjs).
- **Beschreibung:** Die CSP enthält nur `frame-ancestors 'none'`. Es fehlen `script-src`, `object-src`, `base-uri` und ein `Referrer-Policy`-Header. Aktuell gibt es keine XSS-Lücke (React escaped, Markdown erzeugt nur einen Baum, Links nur `http(s)`, `mailto` und relative Pfade).
- **Auswirkung:** Keine zweite Verteidigungslinie, falls künftig eine Lücke entsteht.
- **Beleg:** Code.
- **Vorschlag:** CSP mit Nonce für die Next.js-Skripte, `object-src 'none'`, `base-uri 'self'`, `Referrer-Policy: same-origin`.

### A-12 · niedrig · Betrieb · Entwicklungsmodus als Standard des Server-Einstiegs

- **Ort:** [`src/server/main.ts:38`](src/server/main.ts).
- **Beschreibung:** `dev: process.env.NODE_ENV !== 'production'` startet Next.js im Entwicklungsmodus, sobald `NODE_ENV` fehlt. Dockerfile und `scripts/start.sh` setzen es, ein manueller Start mit `node build/server.mjs` nicht.
- **Auswirkung:** Ein falsch gestarteter Server läuft mit Hot-Reload, ausführlichen Fehlern und schlechter Leistung.
- **Beleg:** Code.
- **Vorschlag:** Nur bei `NODE_ENV === 'development'` in den Entwicklungsmodus gehen.

### A-13 · niedrig · Performance/Skalierung · Jede Chatnachricht löst Abrufe bei allen Lesern aus

- **Ort:** [`src/ui/chat/unread-chats.tsx:14`](src/ui/chat/unread-chats.tsx) und `:26`, [`src/server/realtime/hub.ts:16`](src/server/realtime/hub.ts) (`files:changed` wird nicht gebündelt, Aufrufer in `src/server/files/uploads.ts:419`, `manage.ts:24`, `categories.ts:53`).
- **Beschreibung:** Jeder Client im Raum lädt nach `chat:message` innerhalb von 300 ms `/chat/unread` neu. Im Raum „Allgemein“ wächst die Last mit Clients mal Nachrichten.
- **Auswirkung:** **Vermutung** aus den Messwerten in `docs/performance.md` (rund 750 Anfragen je Sekunde für `/chat/unread` bei 60 Clients auf dem Entwicklungsrechner): Bei 150 Clients und reger Unterhaltung im Hauptraum entstehen bis zu 500 Anfragen je Sekunde nur für die Zähler.
- **Vorschlag:** Zähler bei `chat:message` im Client lokal erhöhen und nur bei Rechte- oder Lesestandsänderung neu laden. `files:changed` wie `notifications:changed` bündeln und mit Zufallsverzögerung abrufen.

### A-14 · Hinweis · Code-Qualität · Transaktionen teils von Hand

- **Ort:** [`src/server/pages.ts:268-303`](src/server/pages.ts), [`src/server/accounts/settings.ts:99-121`](src/server/accounts/settings.ts), [`src/server/database.ts:41-53`](src/server/database.ts), [`src/server/installation/initialize.ts:66-74`](src/server/installation/initialize.ts).
- **Beschreibung:** Zwei Anwendungsfälle wiederholen `BEGIN`/`COMMIT`/`ROLLBACK` statt `inTransaction` zu nutzen. `inTransaction` gibt eine Verbindung zurück in den Pool, auch wenn `ROLLBACK` fehlschlug, `initialize.ts` verwirft sie in diesem Fall.
- **Vorschlag:** Beide über `inTransaction` führen und dort bei fehlgeschlagenem `ROLLBACK` `client.release(true)` aufrufen.

### A-15 · Hinweis · Konsistenz · Reste von „LANtern“

- **Ort:** [`src/server/database.ts:20-21`](src/server/database.ts) und `compose.yaml` (Standard-Datenbankname und -Benutzer `lantern`), [`src/server/environment.ts:4`](src/server/environment.ts) (`LANTERN_*`), [`src/domain/i18n/languages.ts:9`](src/domain/i18n/languages.ts) (Cookie `lantern-language`), [`db/migrations/V004__site_settings.sql:2`](db/migrations/V004__site_settings.sql), `.gitignore` (`/.lantern-dev/`).
- **Beschreibung:** Alle Fundstellen sind dokumentierte Abwärtskompatibilität und getestet (`tests/unit/environment.test.ts`, `tests/integration/language.test.ts`). Dass Datenbank- und Benutzername `lantern` bleiben, auch für neue Installationen, ist laut Arbeitsplan 0.8-12a bewusst entschieden. Für die übrigen Rückfälle gibt es kein Enddatum. Lokal liegen außerdem alte Docker-Images `lantern-web:0.1`, `lantern-initializer:0.1` und `lantern-dev-initializer:0.1` (Rechner, nicht Repository).
- **Vorschlag:** Festhalten, mit welcher Version die `LANTERN_*`-Fallbacks und das alte Cookie entfallen. Ob neue Installationen künftig `leetnet` als Datenbanknamen erhalten, ist eine Entscheidung, keine Korrektur (siehe 0.8-12a).

### A-16 · Hinweis · Betrieb · Keine Healthchecks, Limits und Admin-Protokolle

- **Ort:** [`compose.yaml:55-85`](compose.yaml), alle `console.error`-Aufrufe.
- **Beschreibung:** Der `web`-Dienst hat keinen Healthcheck und keine Ressourcengrenzen. Logs sind unstrukturierte Konsolenausgaben ohne Zugriffsprotokoll. Admin-Aktionen (Passwort zurücksetzen, Konto löschen, Nachricht entfernen, Rechte ändern) werden nirgends protokolliert.
- **Vorschlag:** Healthcheck auf `/` oder einen schlanken `/health`-Einstieg, `mem_limit`, und eine kleine Tabelle `admin_events` mit Akteur, Aktion, Ziel und Zeit.

### A-17 · Hinweis · Konsistenz · Deutsche Programmausgaben in `scripts/start.sh`

- **Ort:** [`scripts/start.sh:9`](scripts/start.sh), `:15`, `:20`, `:24`, `:28`.
- **Beschreibung:** AGENTS.md verlangt englische Programmausgaben. `start.sh` gibt deutsche Fehlermeldungen aus (der Installer `release/leetnet` ist dagegen bewusst zweisprachig).
- **Vorschlag:** Auf Englisch umstellen oder wie den Installer zweisprachig machen.

### Geprüft und ohne Befund

Diese Punkte wurden gezielt untersucht und sind belastbar umgesetzt:

- **Autorisierung serverseitig:** Alle 63 Handler laufen durch `withSignedInAccount` bzw. `rejectForeignOrigin` (Routen-Matrix, 0 Probleme). Jeder Admin-Anwendungsfall prüft `canPerformGlobalAction`, alle 17 Admin-Seiten rufen `requireAdmin()`. Nicht-Admins können sich nicht selbst in die Admin-Gruppe heben.
- **CSRF:** Zustandsändernde Anfragen verlangen ein passendes `Origin`, Cookie `SameSite=Lax`, `HttpOnly`. Socket.IO nur per WebSocket mit Origin-Prüfung.
- **Sitzungen:** 256-Bit-Token, in der Datenbank nur als SHA-256, gleitender Ablauf, Abmelden, Deaktivieren und Passwortänderung trennen auch Live-Verbindungen und Downloads.
- **Injection:** Alle SQL-Parameter gebunden, eingesetzte Fragmente sind feste Spaltennamen oder validierte Zahlen, `ILIKE`-Muster maskiert. Turnier-Aktionen über `Object.hasOwn`.
- **XSS:** Kein `dangerouslySetInnerHTML`, Markdown ohne HTML, sichere Link-Schemata, `rel="noopener noreferrer"`.
- **Datei-Downloads:** Rechte je Anfrage, `Content-Disposition: attachment`, `nosniff`, `CSP: sandbox`, Range-Anfragen sauber, Speicherschlüssel zufällig (keine Pfade aus Nutzereingaben).
- **Uploads:** Reservierung des Speicherplatzes unter Advisory-Lock, Offset-Prüfung, Prüfsumme, atomares Umbenennen, Aufräumen nach Abbruch und Neustart, Rechte beim Abschluss unter Sperre erneut geprüft.
- **Offene Weiterleitung:** `safeReturnPath` lehnt `//`, `/\`, Steuerzeichen und Punktsegmente ab.
- **Reconnect:** Der Chat holt Verpasstes ab der ältesten geladenen Nachricht nach, bei mehr als 200 Nachrichten lädt er neu. Senden ist über `client_message_id` idempotent.
- **Installer:** `umask 077`, Datenbankpasswort zufällig, Admin-Passwort nur in der Umgebung des Initialisierungslaufs, dessen Container danach entfernt wird.
- **Typsicherheit und Lint:** 2 `as unknown as`-Casts in der UI, 4 begründete Lint-Ausnahmen, keine TODOs, `untranslated-files.json` leer.

## 4. Verbesserungspotenzial

### Quick Wins (je unter einem Tag)

1. Body-Größenlimit im Server-Einstieg mit 413 (A-01) und `mem_limit` in Compose.
2. Login-Zähler je Adresse über alle Namen und Semaphore für scrypt (A-02), derselbe Zähler für die Passwortänderung (A-08).
3. `\p{Cf}` in Nicknames und Namen ablehnen, Namen in `<bdi>` rendern (A-06).
4. Sticky-Regex im Markdown-Parser und gekürzter Auszug (A-03).
5. Grenze für Socket-Verbindungen je Sitzung (A-04).
6. `NODE_ENV`-Standard umdrehen (A-12) und Meldungen in `start.sh` angleichen (A-17).
7. `audit/route-matrix.test.ts` als dauerhaften Integrationstest übernehmen, damit eine neue Route ohne Rahmen sofort auffällt.

### Mittlere Vorhaben

1. CI für Push und PR, Browsertests vor jedem Release, Actions per SHA (A-09).
2. Optionale HTTPS-Variante mit vertrauenswürdigem Proxy für die Client-Adresse (A-07, A-10).
3. Vollständige CSP mit Nonce (A-11).
4. Ungelesen-Zähler über Socket-Deltas statt Neuladen, `files:changed` bündeln (A-13).
5. Admin-Protokoll und Healthcheck (A-16).

### Größere Refactorings (nur bei Bedarf)

1. **Gemeinsamer Zustand im Prozess:** Rate-Limiter, Upload-Sperren, Download-Plätze, Socket-Hub und Pool liegen in fünf globalen `Symbol.for`-Registern, weil Next.js den Servercode getrennt vom Einstieg bündelt. Das ist dokumentiert und funktioniert, legt Leetnet aber auf genau einen Prozess fest. Wer je zwei Instanzen braucht, müsste das in PostgreSQL oder einen Socket.IO-Adapter verlagern. Für die Zielgröße einer LAN-Party ist das nicht nötig.
2. **Rechteprüfung per Konvention:** Über 30 Anwendungsfälle in `src/server/` beginnen mit `if (!canPerformGlobalAction(...)) return 'forbidden'`. Ein `withAdmin`-Rahmen analog zu `withSignedInAccount` würde die Wiederholung entfernen und das Vergessen unmöglich machen.
3. **Struktur `src/server/`:** Chat und Dateien haben eigene Ordner, die neun `tournament-*.ts` und die Inhaltsmodule liegen flach daneben. Ein Ordner `src/server/tournaments/` wäre konsistent.

## 5. Testabdeckung

**Einschätzung:** sehr gut. 451 Unit-, 223 Integrations-, 103 Browser- und 12 Systemtests, dazu Harness-Selbsttests, ein Leistungsbudget und Screenshot-Vergleiche. Die Integrationstests prüfen Rechte über echte HTTP- und Socket-Einstiege, Nebenläufigkeit gegen PostgreSQL und Rechteentzug bei laufenden Verbindungen und Downloads. Die Tests sind aussagekräftig: Sie unterscheiden etwa, ob eine zweite Gruppe ein Recht weiter gewährt. Was fehlt, sind Tests für **feindliche Last und feindliche Eingaben**. Die Abdeckung des Servercodes ist mangels Instrumentierung des Testservers nicht als Zahl messbar.

Die fünf wichtigsten fehlenden Tests:

1. **Body-Größe:** Ein Body über dem Limit an `/login`, an einen angemeldeten Einstieg und an den Upload-Einstieg wird mit 413 abgewiesen, ohne dass der Speicher wächst (A-01).
2. **Login-Missbrauch über viele Namen:** Viele Fehlversuche mit wechselnden Nicknames von einer Adresse werden gedrosselt, und eine gültige Anmeldung bleibt unter dieser Last schnell (A-02).
3. **Routen-Matrix:** Jede `route.ts` wird automatisch aufgezählt und auf Anmeldung, Herkunft und Admin-Rechte geprüft (`audit/route-matrix.test.ts` als Vorlage).
4. **Worst-Case-Eingaben mit Zeitgrenze:** Markdown, Auszug, Link-Erkennung und CSV-Import mit pathologischen Eingaben in maximaler Länge (A-03).
5. **Namensregeln:** Bidi-, Format- und verwechselbare Zeichen in Nickname und Klarnamen werden abgelehnt bzw. als „Admin“-Imitat erkannt (A-06). Am Rand dazu: Obergrenze der Socket-Verbindungen je Sitzung (A-04) und Drosselung der Passwortänderung (A-08).

## 6. Offene Fragen an den Auftraggeber

1. **Bedrohungsmodell:** Gelten Teilnehmer als vertrauenswürdig? Davon hängt ab, ob A-02, A-04 und A-06 eher Härtung oder Pflicht sind.
2. **HTTPS:** Soll Leetnet im Party-Netz (auch WLAN) verschlüsselt laufen, und darf dafür ein zusätzlicher Dienst in Compose hinzukommen (A-07, A-10)?
3. **Größenordnung:** Mit wie vielen gleichzeitigen Clients und welcher Server-Hardware rechnest du? Die Leistungsmessungen laufen mit 60 Clients auf einem Entwicklungsrechner.
4. **Aufbewahrung:** Wie lange sollen Chats und Direktnachrichten nach der Party bleiben, und braucht es eine Löschfunktion nach dem Event (Datenschutz)? Derzeit bleiben sie unbegrenzt, auch in Sicherungen.
5. **Nachvollziehbarkeit:** Ist ein Protokoll der Admin-Aktionen erwünscht (A-16)?
6. **CI:** Sollen Prüfungen bei jedem Push in GitHub Actions laufen (A-09), auch mit Blick auf das Kontingent an Laufzeit?
7. **Umbenennung:** Ab welcher Version dürfen die `LANTERN_*`-Fallbacks und der Datenbankname `lantern` entfallen (A-15)?
8. **`npm audit`:** Kannst du das Registry-Token erneuern oder den Audit selbst ausführen? Bekannte Schwachstellen in Next.js 16.4.6, Socket.IO 4.8.4 und `pg` 8.23.1 sind ungeprüft.
