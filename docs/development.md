# Entwicklung

Lokal entwickeln, testen, Releases bauen und mit Claude Code arbeiten.

- [Lokal entwickeln](#lokal-entwickeln)
- [Arbeit mit Claude Code](#arbeit-mit-claude-code)
- [Tests und Harness](#tests-und-harness)
- [Systemtests und Abnahmen](#systemtests-und-abnahmen)
- [Releases](#releases)

## Lokal entwickeln

Du benötigst Node.js 24, npm, Bash und Docker Compose ab 2.33.1. Starte im Projektverzeichnis.

```sh
npm ci
npm run dev
```

`npm run dev` startet PostgreSQL im separaten Compose-Projekt `leetnet-dev`, führt Flyway aus und richtet beim ersten Start das Admin-Konto ein. Öffne `http://127.0.0.1:3000` und melde dich mit dem Nickname **Admin** und dem Passwort **Admin** an. Der Entwicklungsserver und die Datenbank sind über die Loopback-Adresse erreichbar. Next.js und Socket.IO laufen in einem Prozess ([Live-Verbindungen](architecture.md#live-verbindungen-socketio)): Seiten und Komponenten laden heiß nach, Änderungen am Servereinstieg und an `src/server/realtime/` gelten erst nach einem Neustart von `npm run dev`.

Mit `LEETNET_DEV_ADMIN_PASSWORD` kannst du für eine neue Entwicklungsdatenbank ein eigenes Startpasswort setzen. `LEETNET_DEV_PROJECT` erlaubt eine getrennte Entwicklungsinstallation, ihr Standardwert ist `leetnet-dev`. Die Entwicklungsdatenbank bleibt beim Beenden von Next.js erhalten. Bei späteren Starts gilt das zuletzt gespeicherte Passwort.

## Arbeit mit Claude Code

Claude Code liest die [Entwicklungsregeln](../AGENTS.md) über [CLAUDE.md](../CLAUDE.md). Ein Arbeitsplan-Schritt wird dort mit `/schritt <ID>` beauftragt ([Skill](../.claude/skills/schritt/SKILL.md)). Die Agenten [`architektur-review`](../.claude/agents/architektur-review.md) und [`ui-review`](../.claude/agents/ui-review.md) prüfen einen Schritt vor dem Abhaken.

## Tests und Harness

Nach `npm ci` lässt sich der Harness im Projektverzeichnis ausführen.

```sh
npm run check:harness
```

Der Harness läuft nach der Installation lokal. Er prüft den Code mit ESLint und testet seine Regeln an kleinen, temporären TypeScript-Projekten. Dabei müssen gültige Modulimporte bestehen und ein Serverimport aus der UI, ein Importzyklus, ein Typfehler und ein bedingt aufgerufener React-Hook auffallen.

`npm run check:deadcode` ([Prüfung](../scripts/check-deadcode.mjs), Konfiguration in [`knip.json`](../knip.json), Teil von `check:harness`) meldet mit knip ungenutzte Dateien, Exporte, Typen und Abhängigkeiten und selbst ungenutzte CSS-Klassen, Design-Tokens, Textschlüssel und Skripte. Ein Name gilt als benutzt, wenn er irgendwo im Code vorkommt, auch als fester Teil einer zusammengesetzten Klasse (`button-${variant}`). Textschlüssel zählen als benutzt bei `.schluessel` oder als Zeichenkette. `--breakpoint-*`-Tokens sind ausgenommen (sie stehen dokumentarisch in Medienabfragen). Neue Einstiegspunkte (Skripte, Testläufer) trägt man unter `entry` in `knip.json` ein, Werkzeuge, die nur über `node --import` geladen werden (`tsx`), unter `ignoreDependencies`.

Die Pixelschrift `public/fonts/ArialPixel-Leetnet.ttf` des Skins „CS 1.6“ entsteht aus der Originalschrift mit `python3 scripts/build-cs16-font.py` (braucht `fontTools`). Die Datei im Repository wird nur nach einer Änderung am Skript neu erzeugt.

| Entwicklungsstand | Befehl | Was er prüft |
| --- | --- | --- |
| Jetzt, auch ohne App | `npm run check:harness` | Linting, Stylesheet-Regel (`npm run check:styles`), Regel gegen toten Code (`npm run check:deadcode`) und ausführbare Selbsttests der Konfiguration |
| Ab dem ersten Anwendungscode in `0.1-01` | `npm run typecheck` und `npm run check:architecture` | Strikte TypeScript-Prüfung und Abhängigkeiten unter `src/` |
| Unit-Tests | `npm run test:unit` | Komponententests und später fachliche Unit-Tests |
| Integrationstests | `npm run test:integration` | Erstinstallation, Rechte und HTTP-Einstiege mit isolierten PostgreSQL-Testdatenbanken |
| Browsertest | `npm run test:browser` | Bedienung per Tastatur, Layout und Skins im Browser prüfen |
| Systemtests | `npm run test:system` | Compose-Start, Offline-Betrieb, Installation aus dem Release-Archiv auf einem frischen Rechner ohne Internet, Sicherung/Wiederherstellung, Abnahmen der Dateiablage und der Benachrichtigungen und `scripts/test-migrations.sh` |
| Messung der Leistung | `npm run perf` | Seed einer großen Datenbank, Serverzeit und Abfragen je Seite und Einstieg, Pläne der teuersten Abfragen, JavaScript/CSS und Web Vitals je Route (Chromium), Chatzustellung bei 60 Socket.IO-Clients, Speicher des Node-Prozesses. Bericht unter `.cache/perf/`, Verfahren, Budgets und die Optimierungen von 0.8-10 in [`docs/performance.md`](performance.md). Der Datenbank-Pool (`max` 10) liegt auf `globalThis`, `next.config.mjs` setzt für `/fonts/*` 30 Tage Cache |
| Leistungsbudget | `npm run check:perf` | Wie `npm run perf` (Docker Compose und Chromium), scheitert bei überschrittenem Budget aus [`tests/perf/budgets.ts`](../tests/perf/budgets.ts): Abfragezahlen, Assets, sequenzielle Scans und Chatverluste sofort, Zeiten und Speicher erst in 2 von 3 Messungen |
| Messung unter Last | `npm run perf:load` | 60 gleichzeitige Clients je Einstieg: Durchsatz, p95 und Wartezeit im Datenbank-Pool. Bericht unter `.cache/perf/load.md`, Verfahren in [`docs/performance.md`](performance.md) |
| Prüfung ohne Datenbank | `npm run check` | Harness, Typen, Architektur und Unit-Tests |
| Vollständige Prüfung | `npm run check:full` | Zusätzlich Integrations-, Browser- und Systemtests, `check:perf` und Build |

Die Produkttests verwenden den Node-Testläufer mit `tsx` für TypeScript und TSX. Testdateien mit der Endung `.test.ts`, `.test.tsx`, `.test.js`, `.test.mjs` oder `.test.cjs` liegen unter `tests/unit/`, `tests/integration/`, `tests/browser/` beziehungsweise `tests/system/`. Ein leerer Testbereich oder ein fehlgeschlagener Test beendet den jeweiligen Befehl mit einem Fehler. Integrations-, Browser- und Systemtests sowie `check:full` benötigen Docker Compose mit Zugriff auf den Docker-Dienst. Browser- und Systemtests starten Chromium über `launchChromium` (`tests/fixtures/browser.ts`), das alle Seiten auf `de-DE` setzt. Englisch fordert ein Test mit `locale: 'en-US'` an. Für Browser- und Systemtests einmalig `npx playwright install chromium` ausführen. Alternativ kann `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` auf ein vorhandenes Chromium- oder Chrome-Programm zeigen. Die LAN-Abnahmen sind als eigene Schritte im Arbeitsplan aufgeführt.

`npm run test:system` ist nötig bei Änderungen an `compose*.yaml`, `Dockerfile*`, `db/migrations/` oder den Startskripten (`scripts/start.sh`, `scripts/dev.sh`) und vor jeder LAN-Abnahme.

### Einzelne Dateien und Laufumgebung

```sh
npm run test:integration -- tests/integration/login.test.ts
```

```sh
npm run test:browser -- tests/browser/skins.test.ts
```

Statt einzelner Dateien nimmt der Testrunner auch Muster an, etwa `npm run test:browser -- tests/browser/chat*.test.ts`. Ein Muster ohne Treffer bricht den Lauf ab.

Integrations- und Browsertests starten über den [Testrunner](../scripts/run-tests.mjs), denn ein direkter Aufruf mit `node --test` hat keine Testumgebung. Je Lauf entstehen ein PostgreSQL-Container mit einer migrierten und initialisierten Vorlagendatenbank, aus der jeder Test eine eigene Kopie erhält, und ein Produktions-Build, den jeder Test mit dem [Servereinstieg](../src/server/main.ts) gegen seine Datenbank startet ([Laufumgebung](../scripts/test-environment.mjs)). Der Build liegt unter `.cache/leetnet-test-build/` und wird wiederverwendet, solange sich `src/`, `public/`, `tests/fixtures/app/`, `scripts/build-server.mjs`, Abhängigkeiten und Konfiguration nicht ändern. Seiten, die nur Tests brauchen, liegen unter `tests/fixtures/app/` und gelangen weder in `npm run build` noch ins Docker-Image. Entwicklungsserver und `.next/` bleiben unberührt. Nach einem Abbruch räumt der Lauf seine Container und Datenbanken auf. Wurde er hart beendet (`kill -9`), erledigt das der nächste Lauf.

Testdateien laufen parallel: standardmäßig halb so viele wie Prozessorkerne, höchstens 6 (Systemtests höchstens 2). `LEETNET_TEST_CONCURRENCY` setzt einen anderen Wert.

### Screenshot-Vergleich der Galerie

`tests/browser/component-gallery.test.ts` vergleicht die Galerie je Skin mit den Referenzbildern unter `tests/browser/screenshots/` (höchstens 0,1 % abweichende Pixel) und prüft den Textkontrast. Weicht ein Bild ab, liegt die aktuelle Aufnahme unter `.cache/screenshot-failures/`. Nach einer gewollten Änderung werden die Referenzen neu geschrieben und vor dem Einchecken angesehen:

```sh
LEETNET_UPDATE_SCREENSHOTS=1 npm run test:browser -- tests/browser/component-gallery.test.ts
```

Die Bilder hängen von Schriftdarstellung und Chromium-Version ab. Auf einem anderen Rechner können neue Referenzen nötig sein.

### Screenshots für das UI-Review

`npm run ui:screenshots` startet die App wie ein Browsertest mit Beispieldaten und nimmt die genannten Ansichten in jedem Skin bei 1280 und 390 px auf. Bilder und eine Liste (`index.md`, mit HTTP-Status und horizontalem Überlauf) liegen danach unter `.cache/ui-review/`. Jeder Lauf ersetzt den vorigen. Rollen (`participant:`, `visitor:`, sonst Admin), Klicks (`>>Knopfname`) und die Beispieldaten beschreibt [`tests/ui-review/capture.ts`](../tests/ui-review/capture.ts). Es braucht wie die Browsertests Docker Compose und Chromium.

```sh
npm run ui:screenshots -- /admin/participants participant:/chat/rooms/1 '/admin/chat-rooms>>Raum anlegen'
```

Der Claude-Code-Agent [`ui-review`](../.claude/agents/ui-review.md) vergleicht diese Bilder mit [`docs/design-system.md`](design-system.md), und `/schritt` setzt ihn bei jedem Schritt mit Oberfläche ein.

### Screenshots für die Dokumentation

`npm run docs:screenshots` erzeugt die Bilder für README, Dokumentation und Landingpage unter `docs/screenshots/de/` und `en/`. Es startet den Produktions-Build wie ein Browsertest mit der erfundenen Party „ColdOak LAN“ (je Sprache in dieser Sprache) und nimmt jede Ansicht bei 1440 px im Standard-Skin auf. `<ansicht>-<skin>.webp` und `<ansicht>-mobile.webp` (390 px) gibt es für eine Auswahl. Server und Browser stehen auf einer festen Uhrzeit, deshalb ersetzt ein erneuter Lauf ohne Änderung an der Oberfläche die Dateien Byte für Byte (auf demselben Rechner mit derselben Chromium-Version). Daten und Ansichten beschreiben [`tests/docs-screenshots/demo-data.ts`](../tests/docs-screenshots/demo-data.ts) und [`capture.ts`](../tests/docs-screenshots/capture.ts). Die Demo-Zeit liegt im Juni 2030. Sie muss vor der echten Uhr liegen, weil die Datenbank ihre eigene Zeit behält. Es braucht wie die Browsertests Docker Compose und Chromium.

### Laufzeiten

Gemessen am 03.12.2026 auf einem Rechner mit 12 Kernen und vorhandenen Docker-Images:

| Suite | Vorher | Nachher, neuer Build | Nachher, Build aus dem Cache |
| --- | --- | --- | --- |
| `test:integration` | 136 s | 58 s | 52–55 s |
| `test:browser` | 176 s (ein Test lief in eine Zeitüberschreitung) | 36 s | 29 s |
| `test:system` | in den beiden Suiten oben enthalten | 102 s | – |

### Prüfungen auf GitHub

Jeder Push und Pull Request auf `main` startet [`ci.yml`](../.github/workflows/ci.yml): `npm ci`, `npm run check`, `npm run test:integration` und `npm run test:browser`, nur mit Leserechten. Die Systemtests laufen dort nicht, sondern beim Release. Weicht ein Bild der Galerie ab, hängt die Aufnahme als Artefakt `screenshot-failures` am Lauf.

Alle Actions sind auf einen Commit-SHA festgelegt, die Version steht als Kommentar daneben. Der Harness prüft das. Zum Aktualisieren liefert `git ls-remote --tags https://github.com/actions/<name>` den SHA der neuen Version.

## Systemtests und Abnahmen

`bash scripts/test-backup-restore.sh` führt diese Sicherung und Wiederherstellung mit Testkonten und Gruppen in einem eigenen Compose-Projekt aus. Der Test prüft auch Fremdschlüssel, den LAN-Namen, Flyway und die Anmeldung nach dem Wiederanlauf und entfernt anschließend seine Testdaten.

Die [Abnahme der Dateiablage](../tests/system/files-acceptance.test.ts) läuft im selben Offline-Stack: Bild und ein 320-MB-Archiv hochladen, den Upload durch einen Neustart mitten im Abschnitt unterbrechen und fortsetzen, Abbruch und Rechteentzug prüfen. Sie sichert Datenbank und Speicherverzeichnis mit den Befehlen aus [Sicherung und Wiederherstellung](operations.md#sicherung-und-wiederherstellung), löscht beide Volumes, stellt sie wieder her und vergleicht die Prüfsummen der heruntergeladenen Dateien.

```sh
npm run test:system -- tests/system/files-acceptance.test.ts
```

Die [Abnahme der Benachrichtigungen](../tests/system/notifications-acceptance.test.ts) läuft ebenfalls im Offline-Stack mit zwei Konten: Direktnachricht und Ankündigung in Glocke, Toast und Ton, eine Raumnachricht nur als Zähler am Raum, Lesestand und abgeschalteter Ton über erneute Anmeldung und auf einem zweiten Gerät. Wie die Töne klingen, prüft sie nicht.

```sh
npm run test:system -- tests/system/notifications-acceptance.test.ts
```

Der Migrationstest prüft in einem eigenen Compose-Projekt die Testmigrationen und die Anwendungsmigrationen mit befülltem Vorgängerstand. Weitere Systemtests und die Erstinitialisierungs-Integrationstests richten außerdem isolierte Installationen ein und prüfen Wiederholung, parallele Starts, Migrationsfehler und Persistenz nach einem Neustart. Ein internes Docker-Netz und ein nur für Tests verwendeter Browserzugang prüfen den Betrieb ohne externe Anfragen. Beim Abschluss entfernen die Tests ihre Test-Volumes. Für die Tests müssen die Images verfügbar sein oder heruntergeladen werden können. Migrationstest, Sicherung, Compose-Start, Offline-Betrieb, Dateiablage und Benachrichtigungen laufen mit `npm run test:system`.

```sh
bash scripts/test-migrations.sh
```

## Releases

`bash scripts/release.sh <major.minor.patch>` baut für amd64 die Images `ghcr.io/wrth1337/leetnet-web` und `leetnet-migrate` ([`Dockerfile.migrate`](../Dockerfile.migrate): Flyway mit eingebauten Migrationen) und legt in `dist/` die beiden Archive `leetnet-<version>.tar.gz` und `leetnet-<version>-offline-amd64.tar.gz` (mit `images.tar`) samt `.sha256` ab. Ihr Ordner `leetnet/` enthält den Befehl [`release/leetnet`](../release/leetnet), eine `compose.yaml` mit festen Image-Namen und die Datei `VERSION`. `--push` veröffentlicht die Images, `LEETNET_IMAGE_PREFIX` und `LEETNET_DIST_DIR` dienen Tests. Ein Git-Tag `v<version>` startet den Workflow [`release.yml`](../.github/workflows/release.yml): `check`, Integrations-, Browser- und Systemtests. Erst wenn sie bestehen, veröffentlicht ein zweiter Job die Images und hängt die Archive an ein GitHub-Release. Nur dieser Job hat Schreibrechte. Die GHCR-Pakete müssen einmalig auf öffentlich gestellt werden.

Der Befehl kennt zusätzlich `LEETNET_RELEASE_API` (Quelle von `leetnet update`, Vorgabe `https://api.github.com/repos/wrth1337/leetnet`) und `LEETNET_LINK_PATH` (Ort des Links, Vorgabe `/usr/local/bin/leetnet`), beide für Tests. [`tests/unit/leetnet-command.test.ts`](../tests/unit/leetnet-command.test.ts) prüft ihn mit nachgebildetem Docker, [`tests/system/release-install.test.ts`](../tests/system/release-install.test.ts) spielt Installation, Anmeldung, Sicherung, Wiederherstellung und Update aus dem Offline-Archiv auf einem frischen Rechner durch: einem privilegierten Container ohne Netzwerk mit Debian 13 und eigenem Docker ([`tests/fixtures/install-host/`](../tests/fixtures/install-host/Dockerfile)). Die Release-Archive kommen wie von einem USB-Stick hinein. Das Image `leetnet-test-install-host` braucht beim ersten Bauen Internet und bleibt danach erhalten. Der Testrechner muss privilegierte Container erlauben.
