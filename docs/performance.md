# Leistung: Messgrundlage und Budgets

Ziel: LANtern bedient etwa 60 gleichzeitige Teilnehmer auf einem gewöhnlichen Laptop flüssig. Optimiert wird nur, was gemessen ist; jede Optimierung nennt Wert vorher und nachher (Schritt 0.8-10). Dieses Dokument hält das Messverfahren, die Budgets und den Ausgangswert fest.

## Messverfahren (`npm run perf`)

```sh
npm run perf
```

Der Lauf nutzt die Testumgebung ([Testrunner](../scripts/run-tests.mjs), Modus `perf`): Produktions-Build, PostgreSQL-Container mit migrierter Vorlage, danach Seed und Messung in [`tests/perf/`](../tests/perf/). Er braucht Docker Compose, kein Chromium und kein LAN, und dauert einige Minuten.

- **Daten** ([`seed.ts`](../tests/perf/seed.ts)): 60 Konten und 6 Teamgruppen, 8 Chaträume plus „Allgemein“ mit 40 000 Raumnachrichten, etwa 150 Direktgespräche mit 10 000 Nachrichten, Lesestände und Favoriten, 200 Ankündigungen mit 2 000 Kommentaren, 80 Seiten, 5 000 Dateieinträge in 12 Kategorien (1 KB Inhalt je Datei), 60 Programmpunkte und 10 Turniere (K.-o. mit 32 Einträgen, Gruppenphase, Liga, Rangliste, Team, 5 offene). Danach `ANALYZE`.
- **Abfragezähler:** Die Route `/test-queries` gibt es nur im Test-Build (`tests/fixtures/app/`). Sie patcht `pg.Client.prototype.query` und erfasst so jede Abfrage beider Pools, auch in Transaktionen (BEGIN und COMMIT zählen mit). Der Build für `npm run build` und das Docker-Image enthalten sie nicht.
- **Ziele** ([`targets.ts`](../tests/perf/targets.ts)): alle Seiten, alle wiederholbaren GET-Einstiege, der Download und acht Schreib-Einstiege. Nicht gemessen und im Bericht aufgeführt: Einstiege, die nur einmal sinnvoll sind (Löschen, Turnieraktionen, Datei-Upload), und Socket.IO-Ereignisse außer dem Senden in „Allgemein“ (das misst die Chat-Messung).
- **Ablauf je Ziel:** 3 Aufwärmläufe, dann 20 Läufe nacheinander als Admin bzw. Teilnehmer `perf01` (Mitglied in drei Gruppen). Gemessen werden Median und p95 der Zeit bis zum vollständig gelesenen Körper (Serverzeit plus Loopback), die Zeit bis zum ersten Byte, die Zahl der Abfragen je Aufruf (nach 25 ms Ruhe, damit Arbeit nach der Antwort mitzählt) und die Summe ihrer Dauer. Ein unerwarteter Statuscode bricht den Lauf ab.
- **Abfragen:** Die zehn Abfragen mit der größten Gesamtzeit und die fünf häufigsten laufen mit ihren Werten durch `EXPLAIN (ANALYZE, BUFFERS)` (in einer zurückgerollten Transaktion).
- **Browser** ([`browser.ts`](../tests/perf/browser.ts)): Chromium (Playwright, 1280 × 800, ohne Drosselung) öffnet 12 Hauptansichten je dreimal als Erstbesuch (neuer Kontext, leerer Cache). Übertragenes JavaScript und CSS wird je Antwort mit gzip (Stufe 6) bemessen; „routenspezifisch“ ist das JavaScript, das nicht jede gemessene Route lädt. LCP, CLS und INP kommen aus `PerformanceObserver`; INP ist die längste von einem Klick und drei Tab-Eingaben (Median der drei Läufe). Inline-Skripte im HTML zählen nicht mit.
- **Chat** ([`chat-load.ts`](../tests/perf/chat-load.ts)): 60 Socket.IO-Clients (`perf01` bis `perf60`, je eine eigene Sitzung) sind in „Allgemein“; in einer Spitze sendet jeder Client eine Nachricht, verteilt über eine Sekunde (60 Nachrichten, 3 600 Zustellungen). Zustellzeit = Senden bis Eingang beim jeweiligen Client (gleiche Uhr im Messprozess). Fünf Spitzen nacheinander; verlorene und doppelte Nachrichten werden gezählt.
- **Speicher:** RSS des Node-Prozesses aus `/proc` nach den HTTP-Messungen und nach jeder Spitze; Zuwachs von Spitze 2 bis zur letzten.
- **Ausgabe:** `.cache/perf/report.md` (Tabellen mit Budgetvergleich) und `.cache/perf/result.json` (für `check:perf` in 0.8-11). Der Lauf endet auch bei überschrittenem Budget mit Erfolg; scheitern darf erst `check:perf`.

## Budgets

Bedingungen: lokal, Produktions-Build, Seed wie oben, warm, Anfragen nacheinander. Werte auf echter Hardware misst der LAN-Test. Die Zahlen von 0.8-08 stehen als Daten in [`budgets.ts`](../tests/perf/budgets.ts); die Budgets von 0.8-08a nimmt dieser Schritt dort auf, wenn er sie misst.

| Messwert | Budget | Gemessen in |
| --- | --- | --- |
| Seite, Serverzeit | Median ≤ 80 ms, p95 ≤ 150 ms | 0.8-08 |
| GET-Einstieg, Serverzeit | p95 ≤ 50 ms | 0.8-08 |
| Schreib-Einstieg, Serverzeit | p95 ≤ 100 ms; `POST /login` p95 ≤ 400 ms (scrypt) | 0.8-08 |
| Abfragen je Seite | ≤ 12 | 0.8-08 |
| Abfragen je GET-Einstieg | ≤ 6 | 0.8-08 |
| Abfragen je Schreib-Einstieg | ≤ 10 | 0.8-08 |
| Abfragezahl desselben Ziels | gleich in allen Läufen | 0.8-08 |
| Einzelne Abfrage | Mittel ≤ 10 ms, Max ≤ 50 ms | 0.8-08 |
| Sequenzieller Scan in den teuersten Abfragen | nicht über 1 000 gelesene Zeilen | 0.8-08 |
| JavaScript je Route, beim ersten Aufruf übertragen (gzip) | ≤ 250 KB gesamt, ≤ 60 KB routenspezifisch | 0.8-08a |
| CSS je Route (gzip) | ≤ 40 KB | 0.8-08a |
| LCP / INP / CLS der Hauptansichten | ≤ 1,0 s / ≤ 100 ms / ≤ 0,05 | 0.8-08a |
| Chatzustellung bei 60 Clients, Spitze von 60 Nachrichten in 1 s | p95 ≤ 150 ms, Max ≤ 500 ms, keine verlorene oder doppelte Nachricht | 0.8-08a |
| Speicher des Node-Prozesses | RSS nach Last ≤ 300 MB, Zuwachs bei wiederholter Last ≤ 20 MB | 0.8-08a |

**Was als Fehler gilt** (ab 0.8-11, `check:perf`):

- jede Überschreitung einer Abfragezahl, jede schwankende Abfragezahl, jeder sequenzielle Scan über der Grenze, jede verlorene oder doppelte Chatnachricht;
- Zeit- und Speicherwerte erst, wenn sie in 2 von 3 Wiederholungen über dem Budget liegen (Messrauschen).

Liegt der Ausgangswert schon über einem Budget, bleibt das Budget stehen; der Befund unten ist dann eine Aufgabe für 0.8-10.

## Ausgangswert

Gemessen am 11.12.2026 auf einem Laptop mit Intel Core i7-1365U (12 Kerne, 31 GB), Node 24.14, Daten wie oben. Alle Tabellen mit allen Zielen stehen im Bericht des Laufs (`.cache/perf/report.md`).

**Zeiten:** Alle Seiten, GET- und Schreib-Einstiege liegen bei p95 unter 110 ms und damit im Budget; die meisten Seiten brauchen 8 bis 20 ms. Ausnahmen:

| Ziel | Median | Befund |
| --- | --- | --- |
| `/files`, `/files/categories/[id]` | 98 ms | 2,3 MB HTML-Antwort: Alle 5 000 Dateien werden gerendert. Über dem Median-Budget (80 ms). |
| `/admin/announcements` | 29 ms | 552 KB Antwort (200 Ankündigungen ohne Begrenzung) |
| `/admin/pages` | 19 ms | 294 KB Antwort |
| `/tournaments/[id]/leaderboard` | 21 ms | 204 KB Antwort |
| `POST /login` | 144 ms (p95 201 ms) | scrypt, im Budget |

**Abfragen** (Budget Seite ≤ 12, GET ≤ 6, Schreiben ≤ 10; die Sitzungsabfrage zählt immer mit):

| Ziel | Abfragen | Befund |
| --- | --- | --- |
| `/` (Startseite) | 65 | mit Abstand die meisten; vermutlich Abfragen je Eintrag (Schleifen) |
| `/people/[accountId]` | 50 | ebenso |
| `/chat`, Räume, Direktgespräch | 15 | über dem Budget |
| Turnierseiten (alle Unterseiten) | 16 bis 18 | über dem Budget |
| `GET /notifications` | 15 | über dem Budget; 25 ms Median |
| `GET /chat/unread` | 10 | 20 ms Median |
| `GET /chat/list` | 7, `GET /chat/rooms/[id]/messages` 8, `GET /chat/direct/[accountId]/messages` 10, `GET /tournaments/[id]/data` 12 | über dem Budget für GET-Einstiege |
| alle Schreib-Einstiege | 2 bis 7 | im Budget |

Die Abfragezahl war in allen Läufen eines Ziels gleich.

**Langsame Abfragen:**

- Zählung ungelesener Raumnachrichten (Chatliste, Glocke): Mittel 14,7 ms (über 10 ms), Max 21,7 ms; der Plan liest `chat_messages` sequenziell (6 Durchläufe mit je etwa 42 000 Zeilen, zusammen rund 250 000). Ein Index auf den ungelesenen Bereich je Raum fehlt oder wird nicht gewählt.
- Liste der Dateien einer Kategorie: Mittel 10 ms, liest alle 5 000 `files` sequenziell; hängt mit der fehlenden Begrenzung der Seite zusammen.
- Alle übrigen häufigen Abfragen liegen unter 2 ms im Mittel; die Sitzungsabfrage läuft in jeder Anfrage (etwa 1,4 ms).

**Aufgaben für 0.8-10 nach Wirkung:** Abfragen der Startseite und des Profils bündeln; Dateiliste und Verwaltungslisten begrenzen oder seitenweise laden; Ungelesen-Zählung mit passendem Index; gemeinsame Abfragen der Turnier- und Chatseiten teilen; die Sitzungs- und Rechteabfrage je Anfrage prüfen.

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

Befund: Das gemeinsame JavaScript (etwa 200 KB gzip) liegt nur 14 bis 40 KB unter dem Budget; wer es vergrößert, überschreitet es. Der Speicher von 483 MB nach den HTTP-Messungen liegt über dem Budget; er fällt bis zur Chat-Messung auf 272 MB, wird also nicht gehalten, doch die Spitze entsteht vermutlich durch die großen Antworten (`/files` mit 2,3 MB, unbegrenzte Verwaltungslisten) und gehört zu den Aufgaben für 0.8-10. Die Chatzustellung hat auf Loopback große Reserve; das Netz des LANs misst erst der LAN-Test. Die Werte sind lokale Messungen ohne CPU-Drosselung, auf schwächerer Hardware liegen sie höher.
