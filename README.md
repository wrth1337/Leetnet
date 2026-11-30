# LANtern

LANtern ist eine lokal betriebene Webapp für LAN-Partys. Features, Versionen und Abnahmen stehen im [Produktplan](LANtern-Produktplan.md). Die Implementierung folgt dem [Arbeitsplan](LANtern-Arbeitsplan.md). Die [Entwicklungsregeln](AGENTS.md) beschreiben die Zuständigkeiten von Frontend, Fachlogik und Backend.

## Lokal entwickeln

Du benötigst Node.js 24, npm, Bash und Docker Compose ab 2.33.1. Starte im Projektverzeichnis.

```sh
npm ci
npm run dev
```

`npm run dev` startet PostgreSQL im separaten Compose-Projekt `lantern-dev`, führt Flyway aus und richtet beim ersten Start das Admin-Konto ein. Öffne `http://127.0.0.1:3000` und melde dich mit dem Nickname **Admin** und dem Passwort **Admin** an. Der Entwicklungsserver und die Datenbank sind über die Loopback-Adresse erreichbar.

Mit `LANTERN_DEV_ADMIN_PASSWORD` kannst du für eine neue Entwicklungsdatenbank ein eigenes Startpasswort setzen. `LANTERN_DEV_PROJECT` und `LANTERN_DEV_INITIALIZER_IMAGE` erlauben eine getrennte Entwicklungsinstallation; ihre Standardwerte sind `lantern-dev` und `lantern-dev-initializer:0.1`. Die Entwicklungsdatenbank bleibt beim Beenden von Next.js erhalten. Bei späteren Starts gilt das zuletzt gespeicherte Passwort.

## Compose im LAN

Bereite die Images und das Verzeichnis `db/migrations/` vor der Veranstaltung mit Internetzugang auf dem Server vor. Setze eigene Passwörter, zum Beispiel über eine nicht eingecheckte `.env`-Datei oder in der Shell:

```sh
export LANTERN_DB_PASSWORD='<eigenes Datenbankpasswort>'
export LANTERN_ADMIN_PASSWORD='<eigenes Admin-Startpasswort>'
docker compose pull db flyway
docker compose build initialize web
```

Anschließend startet die Installation ohne Download oder Build. Compose wartet auf PostgreSQL, die erfolgreichen Flyway-Migrationen und die Erstinitialisierung, bevor die Webapp startet. Scheitert einer dieser Schritte, bleibt die Webapp gestoppt; `docker compose logs flyway initialize` zeigt die Ursache.

```sh
docker compose up --pull never --no-build -d
docker compose ps -a
```

Die Webapp ist unter `http://<Server-LAN-IP>:3000` erreichbar. `LANTERN_WEB_PORT` ändert den Hostport; `LANTERN_WEB_BIND_ADDRESS` kann die Bindung auf eine bestimmte Hostadresse einschränken. Der Datenbankport ist im regulären Compose-Start nicht veröffentlicht. Das PostgreSQL-Volume bleibt bei `docker compose down` erhalten; danach startet derselbe `up`-Befehl die Installation erneut mit ihren Daten.

## Produktionsbuild starten

Richte die Datenbank mit deinem eigenen Admin-Startpasswort ein und starte dann den Build. [PostgreSQL und Migrationen](#postgresql-und-migrationen)

```sh
npm run build
npm run start
```

Die Startseite ist unter `http://localhost:3000` erreichbar.
`npm run start` startet den Standalone-Build und übernimmt dafür die lokalen Assets in dessen Ausgabeverzeichnis. Mit `PORT` oder `npm run start -- --port 3001` lässt sich der Port ändern; `--hostname 127.0.0.1` beschränkt den lokalen Server auf Loopback.

`src/app/` enthält die Next.js-Einstiege, `src/ui/` die Darstellung und `src/server/` die Anmeldung, die Sitzungsverwaltung und den Datenbankzugriff.

Die geschützte Seite `/account` zeigt den aktuellen Nickname, den Namen und die Gruppenzuordnungen. Sitzungen laufen nach 24 Stunden ab. Beim Abmelden widerruft LANtern die aktuelle Sitzung in PostgreSQL. Das gemeinsame Seitengerüst und die Formularbausteine verwenden den austauschbaren Skin in `src/ui/skins/cs16.css`. Die Schriften liegen mit ihren Lizenzen unter `public/fonts/` und werden lokal ausgeliefert.

Admins sehen in der Navigation den Eintrag „Verwaltung“. Unter `/admin` zeigt das Dashboard die Gruppen und ihre globalen Freigaben. Die Verwaltung prüft das Admin-Kennzeichen bei jedem Aufruf. Für globale Gruppenaktionen genügt eine passende Freigabe in einer der aktuellen Gruppen.

In der Verwaltung können Admins den Namen der LAN-Party ändern. Neue Installationen und bestehende Datenbanken heißen zunächst `LANtern`; der gespeicherte Name erscheint für alle Besucher im Seitenkopf, auf der Startseite und im Browsertitel. Der Footer lautet `Powered bei LANtern`.

## PostgreSQL und Migrationen

Die Compose-Dienste verwenden PostgreSQL `17.11-alpine` und die Flyway-Open-Source-CLI `11.15.0`. PostgreSQL speichert seine Daten im Compose-Volume `postgres_data`. Flyway wartet auf die Datenbank, liest `db/migrations/` und beendet sich nach dem Migrationslauf. Danach richtet der einmalige Dienst `initialize` die Installation ein. Die Migrationen legen Konten, Gruppen, Mitgliedschaften, Aktionen, globale Gruppenfreigaben, den Installationsstatus und Sitzungen an. Ein Konto kann mehrere Sitzungen haben. Beim Löschen eines Kontos entfernt PostgreSQL seine Sitzungen.

Die Nickname-Spalte verwendet für `WHERE nickname = $1` und ihre Eindeutigkeitsprüfung dieselbe ICU-Kollation. `BWirth` und `bwirth` bezeichnen dasselbe Konto, Akzente bleiben unterscheidbar. Eine Umbenennung oder Deaktivierung erhält die Konto-ID und alle Zuordnungen. PostgreSQL verhindert das Löschen noch referenzierter Konten, Gruppen und Aktionen. [PostgreSQL-Kollationen](https://www.postgresql.org/docs/17/collation.html)

Docker und das Compose-Plugin müssen installiert sein. Vor dem ersten Start ein Datenbankpasswort und ein eigenes Admin-Startpasswort setzen, zum Beispiel in der Shell oder in einer nicht eingecheckten `.env`-Datei. Der erste Admin erhält den Nickname `Admin` und gehört zur Standardgruppe `Teilnehmer`. Sein Passwort wird ausschließlich als gesalzener scrypt-Hash gespeichert. Bei späteren Starts wird das Startpasswort nicht erneut angewandt; ein inzwischen geändertes Passwort bleibt erhalten. `LANTERN_DB_NAME` und `LANTERN_DB_USER` sind optional und lauten standardmäßig `lantern`. Das PostgreSQL-Image übernimmt diese Werte beim erstmaligen Anlegen des Volumes; spätere Änderungen an den Umgebungsvariablen ändern keine bestehenden Zugangsdaten.

```sh
export LANTERN_DB_PASSWORD='<eigenes Datenbankpasswort>'
export LANTERN_ADMIN_PASSWORD='<eigenes Admin-Startpasswort>'
docker compose run --build --rm initialize
docker compose run --rm flyway validate
```

Für einen Next.js-Server auf demselben Rechner verwende beim Einrichten zusätzlich `compose.local.yaml`. PostgreSQL ist damit auf `127.0.0.1` erreichbar. Der Standardport ist `5432`. Wähle mit `LANTERN_DB_PORT` bei Bedarf einen freien Port und verwende denselben Wert bei Compose und beim Start von Next.js. Next.js liest dieselben Werte für Datenbankname, Benutzer und Passwort wie die Initialisierung. Mit `LANTERN_DB_HOST` lässt sich der Standardhost `127.0.0.1` überschreiben.

```sh
export LANTERN_DB_PORT=55432
docker compose -f compose.yaml -f compose.local.yaml run --build --rm initialize
```

`docker compose up -d` startet die Initialisierung ebenfalls nach erfolgreicher Migration. Der Dienst verwendet standardmäßig das Image `lantern-initializer:0.1`; `LANTERN_INITIALIZER_IMAGE` kann einen anderen Image-Namen vorgeben.

Für Migration und Prüfung des aktuellen Schemas:

```sh
docker compose run --rm flyway migrate
docker compose run --rm flyway validate
```

| Konfiguration | Bedeutung |
| --- | --- |
| `LANTERN_DB_PASSWORD` | Erforderliches PostgreSQL-Passwort; bei bestehendem Volume muss es zum gespeicherten Passwort passen. |
| `LANTERN_ADMIN_PASSWORD` | Startpasswort für die erste Einrichtung; spätere Änderungen bleiben erhalten. |
| `LANTERN_DB_NAME`, `LANTERN_DB_USER` | Datenbank und Benutzer; jeweils `lantern`, wenn nicht gesetzt. |
| `LANTERN_WEB_PORT`, `LANTERN_WEB_BIND_ADDRESS` | Hostport `3000` und Bindung `0.0.0.0`, wenn nicht gesetzt. |
| `LANTERN_WEB_IMAGE`, `LANTERN_INITIALIZER_IMAGE` | Image-Namen; standardmäßig `lantern-web:0.1` und `lantern-initializer:0.1`. |
| `LANTERN_MIGRATIONS_DIR` | Verzeichnis der Flyway-SQL-Dateien; standardmäßig `db/migrations/`. |
| `LANTERN_DB_HOST`, `LANTERN_DB_PORT` | Für den lokalen Next.js-Prozess Datenbankhost und -port; standardmäßig `127.0.0.1:5432`. In Compose verwendet die Webapp `db:5432`. |
| `PORT` | Port des lokalen `npm run start`; standardmäßig `3000`. |

## Datenmodell und Login

| Migration | Umgesetzter Stand |
| --- | --- |
| `V001__konten_und_gruppen.sql` | Konten und Gruppen mit stabilen IDs, eindeutiger Nickname-Vergleich, eindeutige Konto-Gruppen-Mitgliedschaften sowie globale Aktionen und Gruppenfreigaben. |
| `V002__installation.sql` | Eine Installationszeile referenziert das erste Admin-Konto und die Standardgruppe. |
| `V003__sitzungen.sql` | Mehrere serverseitige Sitzungen pro Konto; beim Löschen eines Kontos werden dessen Sitzungen entfernt. |
| `V004__site_settings.sql` | Der LAN-Name mit Standardwert `LANtern` in der Installationszeile. |

Mitgliedschaften und Freigaben referenzieren Konto-, Gruppen- und Aktionsschlüssel. Gruppenrechte addieren sich; die Installationsreferenzen bleiben bei Deaktivierung eines Kontos erhalten. Der Arbeitsplan zeigt `BEITRAG` bereits als spätere Beziehung; eine Beitragstabelle existiert noch nicht und folgt mit dem Beitragsfeature.

Am Login verläuft der Aufruf vom [Formular](src/ui/login-form.tsx) über den [HTTP-Einstieg](src/app/login/route.ts) zur [Sitzungsverwaltung](src/server/accounts/sessions.ts). [auth-http.ts](src/app/auth-http.ts) liest die Sitzung für geschützte Seiten; die gemeinsame [Rechteprüfung](src/domain/permissions.ts) wird unter anderem im [Admin-Einstieg](src/app/admin/page.tsx) verwendet. Beispiele für die Prüfung sind die [Login-HTTP-Tests](tests/integration/login.test.ts), die [Admin-HTTP-Tests](tests/integration/admin-dashboard.test.ts) und die [Rechte-Unit-Tests](tests/unit/permissions.test.ts).

## Sicherung und Wiederherstellung

Vor einem Update die Webapp stoppen, damit nach dem Sicherungszeitpunkt keine weiteren Änderungen eingehen. PostgreSQL bleibt dabei für `pg_dump` erreichbar. Das Archiv enthält unter anderem Passwort-Hashes und Sitzungen und gehört an einen geschützten Ort. Es sichert eine Datenbank, keine Compose-Konfiguration, Images oder globalen PostgreSQL-Rollen; diese müssen separat bereitstehen. Die folgenden Befehle gelten für die oben eingerichtete Compose-Installation:

```sh
docker compose stop web
umask 077
backup_datei="lantern-$(date +%Y%m%d-%H%M%S).dump"
( set -o noclobber; docker compose exec -T db sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-acl' > "$backup_datei" ) && test -s "$backup_datei"
```

Nur nach erfolgreicher Sicherung fortfahren. Zum Prüfen oder Wiederherstellen zunächst eine **neue, leere** Datenbank anlegen; `createdb` bricht ab, wenn der Name schon existiert. Die laufende Datenbank wird dadurch nicht überschrieben. Für die Validierung müssen die zur Sicherung passenden Migrationsdateien vorhanden sein.

```sh
docker compose exec -T db sh -c 'exec createdb -U "$POSTGRES_USER" lantern_restore_test'
docker compose exec -T db sh -c 'exec pg_restore --single-transaction --exit-on-error --no-owner --no-acl -U "$POSTGRES_USER" -d lantern_restore_test' < "$backup_datei"
docker compose run --no-deps --rm -e 'FLYWAY_URL=jdbc:postgresql://db:5432/lantern_restore_test' flyway validate
docker compose exec -T db sh -c 'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d lantern_restore_test -c "SELECT a.nickname, g.name FROM accounts a JOIN group_memberships m ON m.account_id = a.id JOIN groups g ON g.id = m.group_id ORDER BY a.nickname, g.name"'
```

Ist die Wiederherstellung geprüft und soll diese Datenbank verwendet werden, denselben Namen in der Compose-Konfiguration setzen und die Installation erneut starten. Das ursprüngliche Datenbankvolume und die ursprüngliche Datenbank bleiben dabei erhalten.

```sh
export LANTERN_DB_NAME=lantern_restore_test
docker compose up --pull never --no-build -d
```

`bash scripts/test-backup-restore.sh` führt diese Sicherung und Wiederherstellung mit Testkonten und Gruppen in einem eigenen Compose-Projekt aus. Der Test prüft auch Fremdschlüssel, den LAN-Namen, Flyway und die Anmeldung nach dem Wiederanlauf und entfernt anschließend seine Testdaten.

Der Migrationstest prüft in einem eigenen Compose-Projekt die Testmigrationen und die Anwendungsmigrationen mit befülltem Vorgängerstand. Die Integrationstests richten außerdem isolierte Installationen ein und prüfen Wiederholung, parallele Starts, Migrationsfehler und Persistenz nach einem Neustart. Ein internes Docker-Netz und ein nur für Tests verwendeter Browserzugang prüfen den Betrieb ohne externe Anfragen. Beim Abschluss entfernen die Tests ihre Test-Volumes. Für die Tests müssen die Images verfügbar sein oder heruntergeladen werden können. Die Tests sind in `npm run test:integration` und `npm run test:browser` enthalten.

```sh
bash scripts/test-migrations.sh
```

## Tests und Harness

Nach `npm ci` lässt sich der Harness im Projektverzeichnis ausführen.

```sh
npm run check:harness
```

Der Harness läuft nach der Installation lokal. Er prüft den Code mit ESLint und testet seine Regeln an kleinen, temporären TypeScript-Projekten. Dabei müssen gültige Modulimporte bestehen und ein Serverimport aus der UI, ein Importzyklus, ein Typfehler und ein bedingt aufgerufener React-Hook auffallen.

| Entwicklungsstand | Befehl | Was er prüft |
| --- | --- | --- |
| Jetzt, auch ohne App | `npm run check:harness` | Linting und ausführbare Selbsttests der Konfiguration |
| Ab dem ersten Anwendungscode in `0.1-01` | `npm run typecheck` und `npm run check:architecture` | Strikte TypeScript-Prüfung und Abhängigkeiten unter `src/` |
| Unit-Tests | `npm run test:unit` | Komponententests und später fachliche Unit-Tests |
| Integrationstests | `npm run test:integration` | Flyway, Sicherung, Erstinstallation, Rechte und Compose-Start mit isolierten PostgreSQL-Testdatenbanken |
| Browsertest | `npm run test:browser` | LAN-Namen, Tastatur und lokale Assets in unabhängigen Browsern prüfen |
| Prüfung ohne Datenbank | `npm run check` | Harness, Typen, Architektur und Unit-Tests |
| Vollständige Prüfung | `npm run check:full` | Zusätzlich Integrationstests, Browsertest und Build |

Die Produkttests verwenden den Node-Testläufer mit `tsx` für TypeScript und TSX. Testdateien mit der Endung `.test.ts`, `.test.tsx`, `.test.js`, `.test.mjs` oder `.test.cjs` liegen unter `tests/unit/`, `tests/integration/` beziehungsweise `tests/browser/`. Ein leerer Testbereich oder ein fehlgeschlagener Test beendet den jeweiligen Befehl mit einem Fehler. Integrationstests, Browsertest und `check:full` benötigen Docker Compose mit Zugriff auf den Docker-Dienst. Für den Browsertest einmalig `npx playwright install chromium` ausführen. Alternativ kann `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` auf ein vorhandenes Chromium- oder Chrome-Programm zeigen. Die LAN-Abnahmen sind als eigene Schritte im Arbeitsplan aufgeführt.
