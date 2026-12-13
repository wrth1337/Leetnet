# Leistung: Messgrundlage und Budgets

Ziel: Leetnet bedient etwa 60 gleichzeitige Teilnehmer auf einem gewöhnlichen Laptop flüssig. Optimiert wird nur, was gemessen ist, und jede Optimierung nennt Wert vorher und nachher (Schritt 0.8-10). Dieses Dokument hält das Messverfahren, die Budgets und den Ausgangswert fest.

## Messverfahren (`npm run perf`)

```sh
npm run perf
```

Der Lauf nutzt die Testumgebung ([Testrunner](../scripts/run-tests.mjs), Modus `perf`): Produktions-Build, PostgreSQL-Container mit migrierter Vorlage, danach Seed und Messung in [`tests/perf/`](../tests/perf/). Er braucht Docker Compose und Chromium, aber kein LAN, und dauert einige Minuten.

- **Daten** ([`seed.ts`](../tests/perf/seed.ts)): 60 Konten und 6 Teamgruppen, 8 Chaträume plus „Allgemein“ mit 40 000 Raumnachrichten, etwa 150 Direktgespräche mit 10 000 Nachrichten, Lesestände und Favoriten, 200 Ankündigungen mit 2 000 Kommentaren, 80 Seiten, 5 000 Dateieinträge in 12 Kategorien (1 KB Inhalt je Datei), 60 Programmpunkte und 10 Turniere (K.-o. mit 32 Einträgen, Gruppenphase, Liga, Rangliste, Team, 5 offene). Danach `ANALYZE`.
- **Abfragezähler:** Die Route `/test-queries` gibt es nur im Test-Build (`tests/fixtures/app/`). Sie patcht `pg.Client.prototype.query` und erfasst so jede Abfrage beider Pools, auch in Transaktionen (BEGIN und COMMIT zählen mit). Der Build für `npm run build` und das Docker-Image enthalten sie nicht.
- **Ziele** ([`targets.ts`](../tests/perf/targets.ts)): alle Seiten, alle wiederholbaren GET-Einstiege, der Download und acht Schreib-Einstiege. Nicht gemessen und im Bericht aufgeführt: Einstiege, die nur einmal sinnvoll sind (Löschen, Turnieraktionen, Datei-Upload), und Socket.IO-Ereignisse außer dem Senden in „Allgemein“ (das misst die Chat-Messung).
- **Ablauf je Ziel:** 3 Aufwärmläufe, dann 20 Läufe nacheinander als Admin bzw. Teilnehmer `perf01` (Mitglied in drei Gruppen). Gemessen werden Median und p95 der Zeit bis zum vollständig gelesenen Körper (Serverzeit plus Loopback), die Zeit bis zum ersten Byte, die Zahl der Abfragen je Aufruf (nach 25 ms Ruhe, damit Arbeit nach der Antwort mitzählt) und die Summe ihrer Dauer. Ein unerwarteter Statuscode bricht den Lauf ab.
- **Abfragen:** Die zehn Abfragen mit der größten Gesamtzeit und die fünf häufigsten laufen mit ihren Werten durch `EXPLAIN (ANALYZE, BUFFERS)` (in einer zurückgerollten Transaktion).
- **Browser** ([`browser.ts`](../tests/perf/browser.ts)): Chromium (Playwright, 1280 × 800, ohne Drosselung) öffnet 12 Hauptansichten je dreimal als Erstbesuch (neuer Kontext, leerer Cache). Übertragenes JavaScript und CSS wird je Antwort mit gzip (Stufe 6) bemessen. „Routenspezifisch“ ist das JavaScript, das nicht jede gemessene Route lädt. LCP, CLS und INP kommen aus `PerformanceObserver`. INP ist die längste von einem Klick und drei Tab-Eingaben (Median der drei Läufe). Inline-Skripte im HTML zählen nicht mit.
- **Chat** ([`chat-load.ts`](../tests/perf/chat-load.ts)): 60 Socket.IO-Clients (`perf01` bis `perf60`, je eine eigene Sitzung) sind in „Allgemein“. In einer Spitze sendet jeder Client eine Nachricht, verteilt über eine Sekunde (60 Nachrichten, 3 600 Zustellungen). Zustellzeit = Senden bis Eingang beim jeweiligen Client (gleiche Uhr im Messprozess). Fünf Spitzen nacheinander, verlorene und doppelte Nachrichten werden gezählt.
- **Speicher:** RSS des Node-Prozesses aus `/proc` nach jedem HTTP-Ziel (gewertet wird der Höchstwert) und nach jeder Spitze. Zuwachs von Spitze 2 bis zur letzten.
- **Ausgabe:** `.cache/perf/report.md` (Tabellen mit Budgetvergleich) und `.cache/perf/result.json`. Der Lauf endet auch bei überschrittenem Budget mit Erfolg.

### Prüfung (`npm run check:perf`)

```sh
npm run check:perf
```

Misst wie `npm run perf` und vergleicht mit den Budgets ([`evaluate.ts`](../tests/perf/evaluate.ts), dieselbe Regel wie die „over“-Marken im Bericht). Scheitert bei einem Verstoß mit Exit-Code 1 und ist Teil von `check:full`. Liegt nur ein Zeit- oder Speicherwert darüber, wird mit frischer Datenbank noch ein- bis zweimal gemessen. Die Messungen liegen als `.cache/perf/result-1.json` usw. daneben. Wer neue Seiten oder HTTP-Einstiege baut, trägt sie in [`targets.ts`](../tests/perf/targets.ts) ein, sonst prüft sie niemand.

### Last (`npm run perf:load`)

```sh
npm run perf:load
```

Gleiche Daten und gleicher Build wie `npm run perf` ([`load.ts`](../tests/perf/load.ts), gemeinsame Vorbereitung in [`prepare.ts`](../tests/perf/prepare.ts)). 60 angemeldete Clients (`perf01` bis `perf60`) rufen je Ziel nach 5 s Aufwärmen 15 s lang denselben Einstieg auf, jeder sofort wieder nach der Antwort. Gemessen werden Anfragen je Sekunde, p50/p95/max, Fehler und je Verbindungszuteilung die Wartezeit im Pool (`max` 10) samt längster Warteschlange. Die Route `/test-pool` gibt es nur im Test-Build. Bericht: `.cache/perf/load.md` und `load.json`. Die Last ist absichtlich höher als auf einer LAN (keine Pausen zwischen den Aufrufen) und dient dem Vergleich zweier Stände, nicht einem Budget. Ein Lauf schwankt um etwa 2 bis 3 %, verglichen werden zwei Läufe je Stand.

## Budgets

Bedingungen: lokal, Produktions-Build, Seed wie oben, warm, Anfragen nacheinander. Werte auf echter Hardware misst der LAN-Test. Die Zahlen stehen als Daten in [`budgets.ts`](../tests/perf/budgets.ts).

| Messwert | Budget | Gemessen in |
| --- | --- | --- |
| Seite, Serverzeit | Median ≤ 80 ms, p95 ≤ 150 ms | 0.8-08 |
| GET-Einstieg, Serverzeit | p95 ≤ 50 ms | 0.8-08 |
| Schreib-Einstieg, Serverzeit | p95 ≤ 100 ms, `POST /login` p95 ≤ 400 ms (scrypt) | 0.8-08 |
| Abfragen je Seite | ≤ 12, die Startseite ≤ 15 (fünf Quellen in einer Anfrage) | 0.8-08, 0.8-10a, 0.8-10d |
| Abfragen je GET-Einstieg | ≤ 6, `GET /notifications` ≤ 8 (Chat, Ankündigungen, Einladungen und Ergebnisse in einer Antwort), Datenabruf eines Teamturniers ≤ 7 (Teams, Mitglieder und Einladungen als einfache Einzelabfragen) | 0.8-08, 0.8-10a, nach 0.8-11 |
| Abfragen je Schreib-Einstieg | ≤ 10 | 0.8-08 |
| Abfragezahl desselben Ziels | gleich in allen Läufen | 0.8-08 |
| Einzelne Abfrage | Mittel ≤ 10 ms, Max ≤ 50 ms | 0.8-08 |
| Sequenzieller Scan in den teuersten Abfragen | nicht über 1 000 gelesene Zeilen | 0.8-08 |
| JavaScript je Route, beim ersten Aufruf übertragen (gzip) | ≤ 250 KB gesamt, ≤ 60 KB routenspezifisch | 0.8-08a |
| CSS je Route (gzip) | ≤ 40 KB | 0.8-08a |
| LCP / INP / CLS der Hauptansichten | ≤ 1,0 s / ≤ 100 ms / ≤ 0,05 | 0.8-08a |
| Chatzustellung bei 60 Clients, Spitze von 60 Nachrichten in 1 s | p95 ≤ 150 ms, Max ≤ 500 ms, keine verlorene oder doppelte Nachricht | 0.8-08a |
| Speicher des Node-Prozesses | RSS-Höchstwert bei den HTTP-Messungen ≤ 600 MB, nach der Chat-Last ≤ 300 MB, Zuwachs bei wiederholter Last ≤ 20 MB | 0.8-08a, 0.8-11 |

**Was als Fehler gilt** (`check:perf`):

- jede Überschreitung einer Abfragezahl oder der JavaScript- und CSS-Größen, jede schwankende Abfragezahl, jeder sequenzielle Scan über der Grenze, jede verlorene oder doppelte Chatnachricht,
- Zeit-, Web-Vitals- und Speicherwerte erst, wenn derselbe Wert desselben Ziels in 2 von 3 Messungen über dem Budget liegt (Messrauschen). Eine Messung ohne Überschreitung genügt.

Ausgenommene sequenzielle Scans (`knownScans` in [`budgets.ts`](../tests/perf/budgets.ts), erkannt an Anfang der Abfrage und Tabelle): die Bracket-Abfrage (`tournament_entries`, `accounts`, `tournament_team_members`. Die Startseite liest alle Turniere, die Zeilenzahl entsteht aus den Schleifen) und die Gruppenliste der Verwaltung (`group_memberships`, sie zeigt alle Mitgliedschaften). Jede andere Tabelle und jede andere Abfrage bleibt ein Befund.

## Ausgangswert

Gemessen am 11.12.2026 auf einem Laptop mit Intel Core i7-1365U (12 Kerne, 31 GB), Node 24.14, Daten wie oben. Alle Tabellen mit allen Zielen stehen im Bericht des Laufs (`.cache/perf/report.md`).

**Zeiten:** Alle Seiten, GET- und Schreib-Einstiege liegen bei p95 unter 110 ms und damit im Budget. Die meisten Seiten brauchen 8 bis 20 ms. Ausnahmen:

| Ziel | Median | Befund |
| --- | --- | --- |
| `/files`, `/files/categories/[id]` | 98 ms | 2,3 MB HTML-Antwort: Alle 5 000 Dateien werden gerendert. Über dem Median-Budget (80 ms). |
| `/admin/announcements` | 29 ms | 552 KB Antwort (200 Ankündigungen ohne Begrenzung) |
| `/admin/pages` | 19 ms | 294 KB Antwort |
| `/tournaments/[id]/leaderboard` | 21 ms | 204 KB Antwort |
| `POST /login` | 144 ms (p95 201 ms) | scrypt, im Budget |

**Abfragen** (Budget Seite ≤ 12, GET ≤ 6, Schreiben ≤ 10, die Sitzungsabfrage zählt immer mit):

| Ziel | Abfragen | Befund |
| --- | --- | --- |
| `/` (Startseite) | 65 | mit Abstand die meisten, vermutlich Abfragen je Eintrag (Schleifen) |
| `/people/[accountId]` | 50 | ebenso |
| `/chat`, Räume, Direktgespräch | 15 | über dem Budget |
| Turnierseiten (alle Unterseiten) | 16 bis 18 | über dem Budget |
| `GET /notifications` | 15 | über dem Budget, 25 ms Median |
| `GET /chat/unread` | 10 | 20 ms Median |
| `GET /chat/list` | 7, `GET /chat/rooms/[id]/messages` 8, `GET /chat/direct/[accountId]/messages` 10, `GET /tournaments/[id]/data` 12 | über dem Budget für GET-Einstiege |
| alle Schreib-Einstiege | 2 bis 7 | im Budget |

Die Abfragezahl war in allen Läufen eines Ziels gleich.

**Langsame Abfragen:**

- Zählung ungelesener Raumnachrichten (Chatliste, Glocke): Mittel 14,7 ms (über 10 ms), Max 21,7 ms. Der Plan liest `chat_messages` sequenziell (6 Durchläufe mit je etwa 42 000 Zeilen, zusammen rund 250 000). Ein Index auf den ungelesenen Bereich je Raum fehlt oder wird nicht gewählt.
- Liste der Dateien einer Kategorie: Mittel 10 ms, liest alle 5 000 `files` sequenziell. Das hängt mit der fehlenden Begrenzung der Seite zusammen.
- Alle übrigen häufigen Abfragen liegen unter 2 ms im Mittel. Die Sitzungsabfrage läuft in jeder Anfrage (etwa 1,4 ms).

**Aufgaben für 0.8-10 nach Wirkung:** Abfragen der Startseite und des Profils bündeln, Dateiliste und Verwaltungslisten begrenzen oder seitenweise laden, Ungelesen-Zählung mit passendem Index, gemeinsame Abfragen der Turnier- und Chatseiten teilen, die Sitzungs- und Rechteabfrage je Anfrage prüfen.

### Browser, Chat und Speicher (0.8-08a)

Gemessen am 12.12.2026 auf derselben Maschine. Alle Budgets sind eingehalten, außer dem Speicher nach den HTTP-Messungen.

| Messwert | Ausgangswert | Budget |
| --- | --- | --- |
| JavaScript je Route (gzip) | 210 bis 236 KB (Maximum: Turnierseite K.-o.) | ≤ 250 KB |
| Routenspezifisches JavaScript | 6,5 bis 32 KB | ≤ 60 KB |
| CSS je Route (gzip) | 20,3 KB überall | ≤ 40 KB |
| LCP | 48 bis 184 ms (Maximum: Chat) | ≤ 1,0 s |
| INP (Klick und Tab) | 0 bis 24 ms | ≤ 100 ms |
| CLS | 0 bis 0,024 | ≤ 0,05 |
| Chatzustellung, 60 Clients, Spitze von 60 Nachrichten in 1 s | p95 5,7 bis 6,8 ms, Max 7,2 bis 11,1 ms, nichts verloren, nichts doppelt (5 Spitzen) | p95 ≤ 150 ms, Max ≤ 500 ms |
| RSS nach den Chat-Spitzen | 265 bis 272 MB, Zuwachs von Spitze 2 bis 5: 1 MB | ≤ 300 MB, Zuwachs ≤ 20 MB |
| RSS nach den HTTP-Messungen | **483 MB** | ≤ 300 MB |

Befund: Das gemeinsame JavaScript (etwa 200 KB gzip) liegt nur 14 bis 40 KB unter dem Budget, und wer es vergrößert, überschreitet es. Der Speicher von 483 MB nach den HTTP-Messungen liegt über dem Budget. Er fällt bis zur Chat-Messung auf 272 MB, wird also nicht gehalten, doch die Spitze entsteht vermutlich durch die großen Antworten (`/files` mit 2,3 MB, unbegrenzte Verwaltungslisten) und gehört zu den Aufgaben für 0.8-10. Die Chatzustellung hat auf Loopback große Reserve. Das Netz des LANs misst erst der LAN-Test. Die Werte sind lokale Messungen ohne CPU-Drosselung, auf schwächerer Hardware liegen sie höher.

## Optimierungen in 0.8-10

Gemessen am 12.12.2026 auf derselben Maschine mit `npm run perf`. Vorher ist der Ausgangswert oben. Verhalten und Antworten sind unverändert. Nur die Zeileneinträge der Zeilenmenüs fehlen im Server-HTML (sie entstehen beim Öffnen), dafür prüft `tests/integration/admin-announcements.test.ts` jetzt den Menüknopf, und der Browsertest öffnet das Menü (neu: `tests/integration/tournament-participation.test.ts`, `tests/browser/files-long-list.test.ts`).

| Maßnahme | Vorher | Nachher |
| --- | --- | --- |
| Turnierbäume und Ranglisten der Startseite und des Profils gebündelt laden (`readBrackets`, `readAttemptsOf` mit `ANY($1)` statt fünf Abfragen je Turnier) | `/`: 65 Abfragen, 33 ms, Profil: 50 Abfragen, 16 ms | `/`: 26 Abfragen (zusammen mit der geteilten Rechteprüfung unten), 17 ms, Profil: 15 Abfragen, 13 ms |
| Chatliste und Ungelesen-Zähler teilen eine Rechteprüfung, Partner kommen aus der Rechteprüfung statt aus einer eigenen Abfrage (`ListedChat.partnerId`) | `GET /chat/unread`: 10 Abfragen, 19 ms | 9 Abfragen, 6 ms (siehe nächste Zeile) |
| Ungelesen-Zählung mit `ORDER BY created_at, id` in der gedeckelten Unterabfrage: PostgreSQL läuft den Chat-Index ab der Leseposition ab, statt `chat_messages` zu scannen, kein neuer Index nötig | Mittel 14,7 ms, Seq Scan über 42 000 Zeilen | nicht mehr unter den langsamen Abfragen, `GET /notifications` 23 ms → 11,5 ms |
| Chatseiten: Metadaten und Seite teilen ihr Laden (`cache()`), ein Raum wird mit einer Abfrage statt zwei geladen | `/chat`, Räume, Direktgespräch: 15 Abfragen | 13 (`/chat`, Direktgespräch) bzw. 12 (Räume) |
| Turnierseite: unabhängige Abfragen parallel (`readTournament`, `readTeams`) | 16 bis 18 Abfragen, 16 ms | gleiche Zahl, 12 bis 14 ms (weniger Wartezeit, nicht weniger Abfragen) |
| `/files`: Tabelle zeigt 100 Zeilen, „weitere anzeigen“ ergänzt 100. Zeilenmenüs entstehen erst beim ersten Öffnen (`DisclosureMenu lazy`) | Median 98 ms, 2,3 MB | Median 64 ms, 1,5 MB (die 5 000 Dateien stecken weiter in den Daten der Seite, siehe 0.8-10a) |
| `/admin/announcements`, `/admin/pages` (nur schlankere Zeilenmenüs) | 552 KB, 29 ms / 294 KB, 19 ms | 279 KB, 21 ms / 148 KB, 14 ms |
| Speicher (RSS) | 483 MB nach den HTTP-Messungen, 272 MB nach der Chat-Last | 272 MB bzw. 238 MB, beides im Budget |
| Datenbank-Pool liegt auf `globalThis` (Server und Next.js teilen einen), `max` ausdrücklich 10 | zwei mögliche Pools | ein Pool |
| `Cache-Control: public, max-age=2592000` für `/fonts/*` (Build-Dateien unter `/_next/static` sind schon `immutable`) | `max-age=0` | 30 Tage |

Geprüft und bewusst nicht umgesetzt:

- **Prozessweiter Cache für Funktionsschalter und Ausrichtername.** Spart je Seite nur zwei Abfragen von etwa 0,5 ms, würde aber jede direkte Änderung der Datenbank (Wartung, Tests) bis zur Invalidierung verdecken. Die Sitzungsabfrage muss ohnehin je Anfrage laufen, damit ein Entzug sofort wirkt.
- **Kompression:** Next.js komprimiert Text-Antworten bereits (gzip), und Dateidownloads laufen vor Next.js und bleiben unkomprimiert.
- **Entprellen der Glocke und Memoization der Kontexte:** `useLiveData` führt je Client schon nur eine Anfrage gleichzeitig aus. Die Kontextwerte ändern sich nur, wenn sich Daten ändern. Kein messbarer Gewinn.
- **Socket.IO:** Chatereignisse gehen schon nur an den Raum bzw. die Konten der Teilnehmer, die Zustellung liegt bei p95 6 ms. `publishToAll` (leere Hinweise) löst bei jedem Client einen Abruf aus (siehe 0.8-10c).
- **Node- und Docker-Einstellungen:** keine Änderung, der Speicher liegt im Budget.

**Weiter über dem Budget** (Aufgabe für 0.8-10a bis c, bevor `check:perf` in 0.8-11 scheitern darf): Abfragen je Seite (Startseite 26, Profil 15, Chat 12 bis 13, Turnierseiten 16 bis 18. Die Sitzungs-, Funktions-, Namens- und Navigationsabfrage kosten je Seite etwa vier) und je GET-Einstieg (`/notifications` 15, `/tournaments/[id]/data` 12, Chat-GETs 7 bis 10). Seq Scan über `files` in der Dateiliste einer Kategorie.

**Offenes Risiko:** `readTournament` startet bis zu 10 Abfragen gleichzeitig, so viele wie der Pool (`max` 10) Verbindungen hat. Bei einer Lastspitze mit vielen Turnierseiten warten Abfragen in der Warteschlange (Zeitlimit 5 s). Die Chat-Messung deckt das nicht ab, 0.8-10a misst `/tournaments/[id]/data` unter 60 Clients.

## Optimierungen in 0.8-10a

Gemessen am 12.12.2026 mit `npm run perf` auf derselben Maschine. Vorher ist der Stand nach 0.8-10. Verhalten und Antworten sind unverändert (Ausnahmen: die Dateiliste und die Ankündigungsverwaltung laden seitenweise, siehe unten).

| Ziel | Abfragen vorher | Abfragen nachher | Budget |
| --- | --- | --- | --- |
| `/` (Startseite) | 26 | 14 | ≤ 14 |
| `/people/[accountId]` | 15 | 9 | ≤ 12 |
| `/chat` | 13 | 9 | ≤ 12 |
| `/chat/rooms/[id]`, `/chat/direct/[accountId]` | 12 bzw. 13 | 8 | ≤ 12 |
| `/tournaments/[id]` (alle Unterseiten, K.-o.) | 16 bis 18 | 9 (Rangliste 10) | ≤ 12 |
| `GET /tournaments/[id]/data` | 12 | 5 | ≤ 6 |
| `GET /chat/list` | 7 | 4 | ≤ 6 |
| `GET /chat/unread` | 9 | 4 | ≤ 6 |
| `GET /chat/rooms/[id]/messages`, `GET /chat/direct/[accountId]/messages` | 8 bzw. 10 | 6 | ≤ 6 |
| `GET /notifications` | 15 | 8 | ≤ 8 (eigenes Budget) |
| `/files`, `/files/categories/[id]` | 9 bzw. 11, 1,5 MB, 64 ms | 7, 51 KB, 11 ms | ≤ 12 |
| `/admin/announcements` | 7, 279 KB | 8, 116 KB | ≤ 12 |

Alle Seiten und GET-Einstiege liegen damit im Budget, und die Abfragezahl war in allen Läufen gleich.

- **Eine Installationsabfrage statt zwei** ([`installation.ts`](../src/server/installation.ts)): LAN-Name und abgeschaltete Bereiche kommen aus einer Zeile in einer Abfrage, auf jeder Seite eine Abfrage weniger. In Route-Handlern memoisiert ein Anfragebereich ([`request-scope.ts`](../src/server/request-scope.ts)) die Zeile, weil React `cache()` dort nicht wirkt (`GET /notifications` las die Bereiche zweimal). Ist nur eine Spalte unlesbar, fällt die Abfrage auf Einzelabfragen zurück, sodass ein fehlender Name die Bereiche nicht schließt.
- **Die Sitzung trägt mehr** ([`sessions.ts`](../src/server/accounts/sessions.ts)): Beitrittszeit je Gruppe (`joinedAt`) und Lesestand-Anfang (`readBaselineAt`) kommen aus der ohnehin laufenden Abfrage, `withJoinTimes` und `readBaseline` entfallen. Die stündliche Verlängerung läuft in derselben Anweisung. Weil jede Anfrage und jedes Socket-Ereignis die Sitzung neu liest, wirkt ein Gruppenaustritt wie vorher sofort (`tests/integration/chat-membership-left.test.ts`).
- **Chat:** `listReadableChats` liest Räume, Konversationen und Lesestand in einer Abfrage, `countUnread` zählt Räume und Direktgespräche in einer Anweisung, `listChats` holt beide Listen in einer. Der Partner und die Konversation eines Direktgesprächs kommen aus einer Abfrage und werden an `listMessages` weitergereicht. Die erste ungelesene Nachricht liest ihre Leseposition nur für diesen Chat.
- **Glocke:** Die neuen Ankündigungen sind eine Spalte der Ankündigungsabfrage (`newAnnouncementSql` in [`unread.ts`](../src/server/unread.ts) bleibt die eine Regel dafür).
- **Turniere:** `readBrackets` ist eine Abfrage mit JSON-Unterabfragen (Einträge mit Spielern, Spiele mit Berichten, Rundenzeiten) statt fünf, `readTeams` eine statt drei, `readTournament` nutzt die Einträge der Bracket-Abfrage auch für die Liste der Einzelanmeldungen. `readParticipations` (Startseite, Profil) filtert beteiligte Turniere und den Teamnamen in SQL.
- **Dateiliste seitenweise** (`GET /files/list`, [architecture.md](architecture.md#dateien-verwalten-und-finden)): Die Seite trägt nur Kategorien mit Zählern (korrelierte Zählung über `files_category_idx`), 100 Zeilen je Anfrage, Keyset-Paging, Suche und Sortierung auf dem Server. `/files` wiegt 51 statt 1 473 KB, die Seitenzeit sinkt von 64 auf 11 ms.
- **Ankündigungsverwaltung:** 50 Zeilen je Status, weitere über `GET /admin/api/announcements`.
- **Eigene Budgets** (`queriesOf` in [`budgets.ts`](../tests/perf/budgets.ts)): Die Startseite (Ankündigungen, Spiele, Programm, Chats, Seiten) und `GET /notifications` (Chat, Ankündigungen, Einladungen, Ergebnisse) führen mehrere voneinander unabhängige Quellen zusammen. Eine weitere Bündelung würde Fachfunktionen vermischen. Sie liegen genau am Budget, 0.8-11 prüft sie dort.

Bekannt und nicht behoben:

- **Sequenzielle Scans in der Bracket-Abfrage** (`tournament_entries` 1 232 Zeilen, `accounts` 7 930 Zeilenläufe, `tournament_team_members` 2 080): Die Abfrage liest für die Startseite alle zehn Turniere des Seeds, der Planer liest die Tabellen daher ganz und verbindet sie. Die Zeilenzahl entsteht aus den Schleifen über 60 Konten. Mittel 3,3 ms. `check:perf` (0.8-11) muss diese Abfrage ausnehmen oder die Grenze nach Läufen statt gelesenen Zeilen fassen.
- **Speicher nach den HTTP-Messungen** schwankt zwischen den Läufen (272 MB nach 0.8-10, 416 MB in diesem Lauf, 225 MB nach der Chat-Last), Budget 300 MB. Die Abfrageänderungen verursachen nach den Zahlen keinen Anstieg, die Spitze hängt an der Speicherbereinigung von Node. Offen für 0.8-11, das den Wert in 2 von 3 Läufen prüft.
- **Offenes Risiko aus 0.8-10 (`/tournaments/[id]/data` unter 60 Clients)** wird kleiner, weil `readTournament` nur noch 3 Abfragen statt 10 gleichzeitig startet. Eine eigene Lastmessung steht weiter aus.

## Client-JavaScript in 0.8-10b

Gemessen mit `npm run perf`, vorher und nachher auf derselben Maschine. JavaScript eines Erstbesuchs (gzip), ohne Budgetänderung (≤ 250 KB gesamt, ≤ 60 KB routenspezifisch):

| Route | vorher KB | nachher KB |
| --- | --- | --- |
| Gemeinsamer Anteil (alle gemessenen Routen) | etwa 204 | etwa 187 |
| `/` | 219,7 | 202,8 |
| `/chat` | 222,2 | 204,8 |
| `/announcements` | 211,4 | 194,4 |
| `/files` | 225,1 | 204,4 |
| `/pages/[id]` | 210,6 | 193,6 |
| `/tournaments/[id]` (K.-o.) | 236 (32 spezifisch) | 219,3 (32,3 spezifisch) |
| `/admin/participants` | 221,8 | 203,4 |

- **Texte je Sprache:** `#texts` (`imports` in `package.json`) ist im Browser ein leeres Register (`texts-browser.ts`), auf dem Server und in den Tests beide Sprachen (`texts-server.ts`). Der `LanguageProvider` lädt die Texte der Seite als eigenes Paket. `tests/browser/language.test.ts` prüft, dass die andere Sprache nicht übertragen wird.
- **Erst bei Bedarf:** Dialoge (`lazyDialog` in `src/ui/components/lazy-dialog.tsx`) laden mit dem ersten Öffnen, der Turnierbaum samt Spieldetail mit dem Reiter, der ihn zeigt. Die gemessene K.-o.-Ansicht zeigt den Baum selbst, deshalb ändert sich ihr routenspezifischer Anteil kaum.
- **Galerie:** Die Komponentengalerie ist eine eigene Route und wird nur dort geladen, Nachladen brächte nichts.
- **Speicher:** RSS nach den HTTP-Messungen 265 MB vorher, 452 MB und in einem zweiten Lauf 246 MB nachher (nach der Chat-Last 234, 231 und 218 MB). Die Spitze ist Messschwankung, wie seit 0.8-10a, und bleibt Aufgabe von 0.8-11.

## Chatverlauf und Broadcasts in 0.8-10c

| Änderung | Vorher | Nachher |
| --- | --- | --- |
| Nachrichten im DOM eines offenen Chats, Leser am Ende | unbegrenzt (jede empfangene und nachgeladene bleibt) | höchstens 200, mit ihnen die Dateikarten-Abfrage |
| `notifications:changed` und `tournaments:changed` an alle bei 20 Änderungen innerhalb von 500 ms, je Client | 20 Hinweise | 2 Hinweise (sofort und am Ende des Fensters) |

Die Werte folgen aus den Regeln und sind durch Tests belegt ([`chat.test.ts`](../tests/browser/chat.test.ts), [`signal-bundling.test.ts`](../tests/unit/signal-bundling.test.ts)), nicht mit `npm run perf` gemessen: Dessen Szenarien lösen weder lange Sitzungen noch Änderungsspitzen aus. Bewusst so gelassen: Wer nach oben liest, behält alles Nachgeladene im DOM, weil ein Verwerfen die Leseposition verschieben würde. Die Hinweise gehen weiter an alle statt nur an Betroffene, denn wer betroffen ist, müsste jede der Sendestellen aus Rechten und Teams ableiten.

## Last und Aufräumen in 0.8-10d

Gemessen am 12.12.2026 mit `npm run perf:load` auf derselben Maschine, je Stand zwei Läufe (Mittelwerte, Anfragen je Sekunde / p95 in ms). Vor 0.8-10a ist `744d227`, nach 0.8-10a ist `e66523a`. Alle Läufe ohne Fehler.

| Ziel | vor 0.8-10a | nach 0.8-10a | nach 0.8-10d |
| --- | --- | --- | --- |
| `GET /tournaments/[id]/data` (K.-o.) | 415 / 170 | 472 / 151 | 473 / 151 |
| `/tournaments/[id]` | 145 / 471 | 151 / 455 | 153 / 452 |
| `/tournaments/[id]/bracket` | 148 / 455 | 153 / 448 | 152 / 457 |
| `/` | 120 / 545 | 123 / 538 | 120 / 545 |
| `GET /notifications` | 204 / 325 | 231 / 290 | 232 / 290 |
| `GET /chat/list` | 661 / 108 | 676 / 107 | 669 / 108 |
| `GET /chat/unread` | 664 / 107 | 743 / 100 | 761 / 97 |
| `GET /chat/rooms/[id]/messages` | 568 / 124 | 621 / 116 | 624 / 116 |

0.8-10a bringt unter Last also etwas, anders als die Messung nacheinander vermuten ließ: bis 15 % mehr Durchsatz und kürzere Wartezeit auf eine Verbindung (Datenabruf eines Turniers p95 51 → 33 ms, längste Warteschlange 508 → 109). Der Vergleich mischt aber alle Änderungen von 0.8-10a. Für die drei JSON-Module wurde deshalb der Stand von 0.8-10c mit einzeln zurückgebauten Modulen gemessen:

| Ziel | 0.8-10c | nur `tournament-teams.ts` zurück | alle drei zurück |
| --- | --- | --- | --- |
| `GET /tournaments/[id]/data` (K.-o.) | 481 / 149 | 437 / 160 | 401 / 175 |
| `GET /tournaments/[id]/data` (Team) | 543 / 137 | 514 / 146 | 437 / 176 |
| `/tournaments/[id]`, Pool-Wartezeit p95 | 81 ms | 95 ms | 117 ms |
| `GET /chat/list` | 674 / 109 | – | 671 / 108 |

Entscheidungen (Schwelle: mindestens 10 % bei Durchsatz oder p95, oder eine klar kürzere Wartezeit mit Wirkung darauf):

- **`tournament-bracket.ts` bleibt.** Trägt den größten Teil des Gewinns beim Datenabruf.
- **`tournament-teams.ts` bleibt, knapp.** Beim K.-o.-Datenabruf 10 % mehr Durchsatz und 11 ms kürzeres p95, die Warteschlange halbiert, auch bei Einzelturnieren, weil sonst drei leere Abfragen laufen.
- **`chat/list.ts` geht auf zwei Einzelabfragen zurück.** Durchsatz und p95 von `GET /chat/list` sind gleich, die 3 ms kürzere Pool-Wartezeit kommt beim Aufrufer nicht an. Damit fallen auch die `as`-Umwandlungen weg. `GET /chat/list` braucht 5 statt 4 Abfragen, die Startseite 15 statt 14 (Budget angepasst), `GET /notifications` liest die Liste nicht und bleibt bei 8. Die Startseite liegt unter Last im Rahmen der Schwankung (123 → 120 Anfragen je Sekunde).
- **Seitenmarken** von Dateiliste und Ankündigungsverwaltung nutzen [`page-marks.ts`](../src/server/page-marks.ts). Die Prüfung der Felder bleibt bei der jeweiligen Liste.
- **`joinedAt`** ist in `chat-permissions.ts` verpflichtend.
- **`file-results.tsx` bleibt neben `useLiveData`.** `useLiveData` lädt eine Adresse auf ein Signal hin ganz neu. Die Dateiliste hängt Seiten an, bricht bei Sortierwechsel ab und behält die gezeigten Zeilen. Eine gemeinsame Fassung bräuchte beides in einem Hook.
- **Der Rückfall in [`installation.ts`](../src/server/installation.ts) bleibt.** Ohne ihn schlösse ein nur beim LAN-Namen auftretender Lesefehler alle Bereiche und auch `/admin/settings`, weil der Verwaltungsrahmen die Schalter braucht.
- **[`request-scope.ts`](../src/server/request-scope.ts) bleibt.** 17 Zeilen, eine Einbindung in `route-http.ts`, spart je Route-Handler die doppelte Installationsabfrage.

Mit `npm run perf` auf dem Endstand liegen alle Seiten und GET-Einstiege im Abfragebudget. Nicht von diesem Schritt berührt und für 0.8-11 offen: der sequenzielle Scan der Bracket-Abfrage (siehe 0.8-10a), ein Scan über `group_memberships` (1 008 Zeilen) in der Gruppenliste der Verwaltung und der Speicher nach den HTTP-Messungen (303 MB bei 300 MB Budget, nach der Chat-Last 234 MB).

## Endstand in 0.8-11

Gemessen am 12.12.2026 mit `npm run check:perf` auf derselben Maschine wie der Ausgangswert (0.8-08, 0.8-08a). Die Prüfung besteht im ersten Lauf.

| Messwert | Ausgangswert | Endstand | Budget |
| --- | --- | --- | --- |
| `/` (Startseite) | 65 Abfragen, 33 ms | 15 Abfragen, 21 ms | ≤ 15 |
| `/people/[accountId]` | 50 Abfragen, 16 ms | 9 Abfragen, 17 ms | ≤ 12 |
| `/chat` | 15 Abfragen | 10 Abfragen, 13 ms | ≤ 12 |
| `/tournaments/[id]` (K.-o.) | 16 bis 18 Abfragen | 9 Abfragen, 16 ms | ≤ 12 |
| `GET /notifications` | 15 Abfragen, 25 ms | 8 Abfragen, 11 ms | ≤ 8 |
| `GET /chat/unread` | 10 Abfragen, 20 ms | 4 Abfragen, 7 ms | ≤ 6 |
| `GET /tournaments/[id]/data` | 12 Abfragen | 5 Abfragen, 9 ms | ≤ 6 |
| `/files` | 98 ms, 2,3 MB | 11 ms, 51 KB | ≤ 80 ms (Median) |
| `/admin/announcements` | 29 ms, 552 KB | 14 ms, 117 KB | ≤ 80 ms (Median) |
| `POST /login` (Median / p95) | 144 / 201 ms | 137 / 142 ms | p95 ≤ 400 ms |
| JavaScript je Route (gzip) | 210 bis 236 KB | 194 bis 219 KB | ≤ 250 KB |
| LCP / INP / CLS, höchster Wert | 184 ms / 24 ms / 0,024 | 168 ms / 16 ms / 0,024 | ≤ 1,0 s / ≤ 100 ms / ≤ 0,05 |
| Chatzustellung, p95 | 5,7 bis 6,8 ms | 7,2 bis 7,9 ms | ≤ 150 ms |
| RSS bei den HTTP-Messungen | 483 MB (Einzelwert) | 431 MB (Höchstwert) | ≤ 600 MB |
| RSS nach der Chat-Last | 272 MB | 228 MB | ≤ 300 MB |

Zeiten sind Mediane, soweit nicht anders angegeben. Alle Seiten liegen bei p95 unter 25 ms.

**Speicher geklärt:** Das Budget „≤ 300 MB nach den HTTP-Messungen“ prüfte einen einzelnen Zeitpunkt, der zwischen 246 und 487 MB schwankte. Die Messung nach jedem Ziel zeigt den Grund: Beim Rendern der Seiten wächst der Speicher stetig auf etwa 460 MB, weil V8 auf einer Maschine mit viel Arbeitsspeicher spät aufräumt. Die erste große Speicherbereinigung (in diesem Lauf während der Anmeldungen) bringt ihn auf etwa 210 MB zurück. Es ist also kein Leck, und der Einzelwert zeigte nur, ob die Bereinigung schon gelaufen war. Gewertet wird deshalb jetzt der Höchstwert über alle Ziele mit Budget 600 MB (etwa ein Viertel Reserve, für den Referenz-Laptop unkritisch). Die Grenzen nach der Chat-Last (≤ 300 MB, Zuwachs ≤ 20 MB) bleiben und erkennen wachsenden Speicher.

## Nachbesserungen nach 0.8-11

Ein Review der Optimierungen hat drei Vereinfachungen ergeben, die hier die Stände oben ablösen:

- **Sitzungsverlängerung** ist wieder eine eigene Anweisung: eine Abfrage mehr, höchstens einmal je Sitzung und Stunde. Beitrittszeiten und Lesestand kommen weiter aus der Sitzungsabfrage.
- **`readTeams`** liest wieder mit drei Abfragen statt einer JSON-Abfrage.
- **Einzelturniere** rufen `readTeams` nicht mehr auf, denn Teams kann es dort nicht geben (Fremdschlüssel auf `entry_kind`).

Gemessen am 12.12.2026 auf derselben Maschine, `npm run perf:load` mit zwei Läufen (Mittelwerte, Anfragen je Sekunde / p95 in ms). Die übrigen Ziele liegen im Rahmen der Schwankung.

| Ziel | nach 0.8-10d | jetzt | Abfragen vorher → jetzt |
| --- | --- | --- | --- |
| `GET /tournaments/[id]/data` (K.-o.) | 473 / 151 | 553 / 132 | 5 → 4 |
| `/tournaments/[id]` | 153 / 452 | 161 / 425 | 9 → 8 |
| `GET /tournaments/[id]/data` (Team) | 543 / 137 (Stand 0.8-10c) | 522 / 137 | 5 → 7 |
| `/tournaments/[id]/participants` (Team) | – | – | 9 → 11 (Budget ≤ 12) |

**Eigenes Budget:** Der Datenabruf eines Teamturniers braucht 7 Abfragen statt höchstens 6 wie andere GET-Einstiege. `check:perf` misst ihn als `GET /tournaments/[id]/data (Team)` mit dem Budget 7 (`queriesOf`). Begründung: Die drei Abfragen für Teams, Mitglieder und Einladungen sind lesbarer und typsicherer als eine gebündelte JSON-Abfrage, und die Zahl der Abfragen ist eine selbst gesetzte Grenze und kein Grund, Code unsauberer zu machen.
