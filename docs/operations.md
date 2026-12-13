# Betrieb

Betrieb aus dem Quellcode, Konfiguration, Speicher (auch NAS), Proxy, Update, Sicherung und Wiederherstellung. Ausrichter, die aus einem Release installieren, lesen die [Installationsanleitung](installation.md). Sie deckt Installation, [Update](installation.md#update), [Sicherung](installation.md#back-up) und [Wiederherstellung](installation.md#restore) ab.

- [Compose im LAN](#compose-im-lan)
- [Produktionsbuild starten](#produktionsbuild-starten)
- [PostgreSQL und Migrationen](#postgresql-und-migrationen)
- [Speicherverzeichnis der Dateiablage](#speicherverzeichnis-der-dateiablage)
- [Vorgeschalteter Proxy](#vorgeschalteter-proxy)
- [Sicherung und Wiederherstellung](#sicherung-und-wiederherstellung)

## Compose im LAN

Ausrichter installieren Leetnet aus einem Release mit dem Befehl `leetnet` ([Anleitung](installation.md)). Aus dem Quellcode baut man den Stack mit `compose.yaml` und dem Zusatz `compose.build.yaml`:

```sh
export LEETNET_DB_PASSWORD='<eigenes Datenbankpasswort>'
export LEETNET_ADMIN_PASSWORD='<eigenes Admin-Startpasswort>'
docker compose -f compose.yaml -f compose.build.yaml pull db flyway
docker compose -f compose.yaml -f compose.build.yaml build web
docker compose -f compose.yaml -f compose.build.yaml up --pull never -d
```

`compose.yaml` ist der Stack einer Installation: `db`, die Migrationen (`flyway`), die Erstinitialisierung (`initialize`) und `web`. Die letzten beiden verwenden dasselbe Web-Image (`node build/initialize.mjs` bzw. `node build/server.mjs`). `compose.build.yaml` baut das Web-Image aus dem Quellcode und bindet `db/migrations/` in das offizielle Flyway-Image ein. Compose wartet auf PostgreSQL, die Migrationen und die Erstinitialisierung, bevor die Webapp startet. Scheitert ein Schritt, bleibt die Webapp gestoppt, und `docker compose logs flyway initialize` zeigt die Ursache. `db` und `web` starten nach einem Neustart des Rechners wieder (`restart: unless-stopped`).

Die Webapp ist unter `http://<Server-LAN-IP>:3000` erreichbar. `LEETNET_WEB_PORT` ändert den Hostport, `LEETNET_WEB_BIND_ADDRESS` kann die Bindung auf eine bestimmte Hostadresse einschränken. Der Datenbankport ist im regulären Compose-Start nicht veröffentlicht. Das PostgreSQL-Volume und das Dateivolume `files_data` bleiben bei `docker compose down` erhalten. Wo die Dateien liegen, beschreibt [Speicherverzeichnis der Dateiablage](#speicherverzeichnis-der-dateiablage).

Die `compose.yaml` verzichtet auf `:?` innerhalb eines Rückfalls wie `${NEU:-${ALT:?}}`: Compose 2.26 (Debian 13) meldet den Wert dann als fehlend, obwohl `NEU` gesetzt ist.

## Produktionsbuild starten

Richte die Datenbank mit deinem eigenen Admin-Startpasswort ein ([PostgreSQL und Migrationen](#postgresql-und-migrationen)) und starte dann den Build. `LEETNET_FILES_DIR` nennt ein vorhandenes, beschreibbares Verzeichnis für die Dateiablage ([Speicherverzeichnis](#speicherverzeichnis-der-dateiablage)).

```sh
npm run build
LEETNET_FILES_DIR=/pfad/zum/dateispeicher npm run start
```

Die Startseite ist unter `http://localhost:3000` erreichbar.
`npm run build` erzeugt den Next.js-Build unter `.next/` und den gebündelten Servereinstieg `build/server.mjs`. `npm run start` startet diesen Server. Er braucht daneben `node_modules/`, `public/` und `next.config.mjs`, so liegt er auch im Docker-Image. Mit `PORT` oder `npm run start -- --port 3001` lässt sich der Port ändern, `--hostname 127.0.0.1` beschränkt den lokalen Server auf Loopback.

## PostgreSQL und Migrationen

Docker und das Compose-Plugin müssen installiert sein. Vor dem ersten Start ein Datenbankpasswort und ein eigenes Admin-Startpasswort setzen, zum Beispiel in der Shell oder in einer nicht eingecheckten `.env`-Datei. Der erste Admin erhält den Nickname `Admin` und gehört zu den Standardgruppen `Teilnehmer` und `Admin`. Sein Passwort wird ausschließlich als gesalzener scrypt-Hash gespeichert. Bei späteren Starts wird das Startpasswort nicht erneut angewandt. Ein inzwischen geändertes Passwort bleibt erhalten. `LEETNET_DB_NAME` und `LEETNET_DB_USER` sind optional und lauten standardmäßig `lantern` (der frühere Name der Anwendung, so laufen bestehende Volumes weiter). Das PostgreSQL-Image übernimmt diese Werte beim erstmaligen Anlegen des Volumes. Spätere Änderungen an den Umgebungsvariablen ändern keine bestehenden Zugangsdaten.

```sh
export LEETNET_DB_PASSWORD='<eigenes Datenbankpasswort>'
export LEETNET_ADMIN_PASSWORD='<eigenes Admin-Startpasswort>'
docker compose -f compose.yaml -f compose.build.yaml build web
docker compose -f compose.yaml -f compose.build.yaml run --rm initialize
docker compose -f compose.yaml -f compose.build.yaml run --rm flyway validate
```

Für einen Next.js-Server auf demselben Rechner verwende beim Einrichten zusätzlich `compose.local.yaml`. PostgreSQL ist damit auf `127.0.0.1` erreichbar. Der Standardport ist `5432`. Wähle mit `LEETNET_DB_PORT` bei Bedarf einen freien Port und verwende denselben Wert bei Compose und beim Start von Next.js. Next.js liest dieselben Werte für Datenbankname, Benutzer und Passwort wie die Initialisierung. Mit `LEETNET_DB_HOST` lässt sich der Standardhost `127.0.0.1` überschreiben.

```sh
export LEETNET_DB_PORT=55432
docker compose -f compose.yaml -f compose.build.yaml -f compose.local.yaml run --rm initialize
```

`up -d` startet die Initialisierung ebenfalls nach erfolgreicher Migration. Sie läuft im Web-Image (`leetnet-web:dev`), ihr Code ist [`cli.ts`](../src/server/installation/cli.ts), den `scripts/dev.sh` auch direkt mit Node ausführt. Beim ersten Einrichten übernimmt sie außerdem den LAN-Namen aus `LEETNET_PARTY_NAME` (1 bis 120 Zeichen), sonst gilt die Vorgabe der Datenbank.

Für Migration und Prüfung des aktuellen Schemas:

```sh
docker compose -f compose.yaml -f compose.build.yaml run --rm flyway migrate
docker compose -f compose.yaml -f compose.build.yaml run --rm flyway validate
```

| Konfiguration | Bedeutung |
| --- | --- |
| `LEETNET_DB_PASSWORD` | Erforderliches PostgreSQL-Passwort. Bei bestehendem Volume muss es zum gespeicherten Passwort passen. |
| `LEETNET_ADMIN_PASSWORD`, `LEETNET_PARTY_NAME` | Startpasswort und LAN-Name für die erste Einrichtung. Spätere Änderungen bleiben erhalten. |
| `LEETNET_DB_NAME`, `LEETNET_DB_USER` | Datenbank und Benutzer, jeweils `lantern`, wenn nicht gesetzt. |
| `LEETNET_WEB_PORT`, `LEETNET_WEB_BIND_ADDRESS` | Hostport `3000` und Bindung `0.0.0.0`, wenn nicht gesetzt. |
| `LEETNET_WEB_IMAGE`, `LEETNET_MIGRATE_IMAGE` | Image-Namen, aus dem Quellcode `leetnet-web:dev`, das Flyway-Image ersetzt `compose.build.yaml`. Releases nennen ihre Images fest. |
| `LEETNET_MIGRATIONS_DIR` | Verzeichnis der Flyway-SQL-Dateien, standardmäßig `db/migrations/`. |
| `LEETNET_DB_HOST`, `LEETNET_DB_PORT` | Für den lokalen Next.js-Prozess Datenbankhost und -port, standardmäßig `127.0.0.1:5432`. In Compose verwendet die Webapp `db:5432`. |
| `PORT` | Port des lokalen `npm run start`, standardmäßig `3000`. |

## Speicherverzeichnis der Dateiablage

`LEETNET_FILES_DIR` nennt das Verzeichnis der Dateiablage. Inhalte liegen unter `content/<Speicherkennung>`, unvollständige Uploads unter `partial/<Speicherkennung>` ([Speicher](../src/server/files/storage.ts)). Die Speicherkennung ist eine zufällige UUID. Anzeigenamen kommen in keinem Pfad vor. Beide Unterverzeichnisse müssen auf demselben Dateisystem liegen, damit ein Upload mit einem atomaren Umbenennen abgeschlossen wird. Beim Start legt der Server sie an, schreibt eine Probedatei und benennt sie um. Fehlt das Verzeichnis, ist es nicht beschreibbar oder scheitert das Umbenennen, startet er nicht und meldet `File storage is not usable (LEETNET_FILES_DIR): …`. Das Verzeichnis selbst legt er nicht an, damit ein fehlender Mount nicht unbemerkt die Platte darunter füllt.

Compose bindet das Volume `files_data` unter `/var/lib/leetnet/files` ein. Für ein NAS oder eine eigene Platte setzt `LEETNET_FILES_SOURCE` stattdessen einen Pfad auf dem Server (Bind-Mount):

```sh
export LEETNET_FILES_SOURCE=/mnt/nas/leetnet-files
```

Das Web-Image läuft als Benutzer `node` (UID und GID 1000). Der Pfad muss ihm gehören bzw. für ihn beschreibbar sein:

```sh
sudo chown -R 1000:1000 /mnt/nas/leetnet-files
```

Bei Netzfreigaben bestimmt der Mount die Rechte: NFS etwa mit `all_squash,anonuid=1000,anongid=1000` im Export, CIFS/SMB mit den Mountoptionen `uid=1000,gid=1000`. Die Freigabe muss eingehängt sein, bevor Compose startet.

### Konfiguration

Betriebsvariablen heißen `LEETNET_*`. Installationen von vor der Umbenennung dürfen weiter `LANTERN_*` setzen: Die Webapp, die Initialisierung ([`environment.ts`](../src/server/environment.ts)) und `compose.yaml` lesen die alte Variable, solange die neue nicht gesetzt oder leer ist. Für Test- und Entwicklungsvariablen gilt das nicht. Der Compose-Projektname ist fest `leetnet` (in `compose.yaml`), unabhängig vom Verzeichnisnamen. Ein Stack, der vorher unter einem anderen Projektnamen lief, behält seine Volumes nur mit `docker compose -p <alter Name>`.

| Konfiguration | Bedeutung |
| --- | --- |
| `LEETNET_WEB_MEMORY_LIMIT` | Nur Compose: Speicherlimit des Dienstes `web`, standardmäßig `1g`. Unter Last liegt der Prozess laut Leistungsbudget unter 600 MB ([performance.md](performance.md)). Bei Überschreitung beendet Docker ihn, und `restart: unless-stopped` startet ihn neu. |
| `LEETNET_FILES_DIR` | Speicherverzeichnis, erforderlich. In Compose fest `/var/lib/leetnet/files`. |
| `LEETNET_FILES_SOURCE` | Nur Compose: Volume-Name oder Pfad für das Speicherverzeichnis, standardmäßig `files_data`. |
| `LEETNET_FILES_RESERVE_MB` | Speicher, den Uploads frei lassen müssen, in MiB, standardmäßig `1024`. |
| `LEETNET_UPLOAD_CHUNK_MB` | Größte Abschnittsgröße eines Uploads in MiB (1 bis 256), standardmäßig `16`. |
| `LEETNET_UPLOAD_EXPIRY_HOURS` | Frist in Stunden (1 bis 8760), nach der ein Upload ohne neuen Abschnitt verworfen und sein Teilspeicher frei wird, standardmäßig `24`. |
| `LEETNET_UPLOAD_UNSTARTED_MINUTES` | Frist in Minuten (1 bis 525600) für Uploads, von denen noch kein Abschnitt ankam, standardmäßig `30`. |
| `LEETNET_UPLOAD_MAX_OPEN` | Höchste Zahl offener Uploads je Konto (1 bis 100), standardmäßig `3`. |
| `LEETNET_UPLOAD_ACCOUNT_SHARE_PERCENT` | Anteil des freien Speichers in Prozent (1 bis 100), den die offenen Uploads eines Kontos zusammen reservieren dürfen, sobald es mehr als einen hat, standardmäßig `25`. Ein einzelner Upload darf den ganzen verfügbaren Speicher nutzen. |
| `LEETNET_DOWNLOAD_STALL_SECONDS` | Frist in Sekunden (1 bis 3600), nach der ein großer Download ohne Fortschritt beendet wird und sein Platz frei wird, standardmäßig `60`. |
| `LEETNET_PREVIEW_MAX_MB` | Größte Bilddatei (PNG, JPEG, GIF, WebP) mit Vorschau im Katalog, in MiB (0 bis 1024). `0` zeigt keine Vorschau, standardmäßig `10`. |
| `LEETNET_DEV_FILES_DIR` | Speicherverzeichnis von `npm run dev`, standardmäßig `.leetnet-dev/files`. |

## Vorgeschalteter Proxy

Ein vorgeschalteter Proxy muss WebSockets und den `Host`-Header durchreichen und bei TLS `X-Forwarded-Proto` setzen. Für die Anmeldesperre zählt die Adresse der TCP-Verbindung ([Missbrauchsschutz](architecture.md#missbrauchsschutz-und-sicherheitsheader)).

Leetnet begrenzt die Größe von Anfragen selbst ([Missbrauchsschutz](architecture.md#missbrauchsschutz-und-sicherheitsheader)). Ein vorgeschalteter Proxy braucht nur eine Grenze für Anfragen oberhalb der Abschnittsgröße (bei nginx etwa `client_max_body_size 20m`), keine lange Zeitgrenze. Antworten sollte er nicht zwischenspeichern.

## Sicherung und Wiederherstellung

Eine Installation aus einem Release sichert, stellt wieder her und aktualisiert sich mit `leetnet backup`, `restore` und `update` ([Anleitung](installation.md#back-up)). Die folgenden Schritte von Hand gelten für einen aus dem Quellcode gestarteten Stack (`-f compose.yaml -f compose.build.yaml` an jeden Befehl anhängen). Vor einem Update die Webapp stoppen, damit nach dem Sicherungszeitpunkt keine weiteren Änderungen eingehen. PostgreSQL bleibt dabei für `pg_dump` erreichbar. Das Archiv enthält unter anderem Passwort-Hashes und Sitzungen und gehört an einen geschützten Ort. Es sichert eine Datenbank, keine Dateien, Compose-Konfiguration, Images oder globalen PostgreSQL-Rollen. Die Dateien sichert der Befehl unter [Dateien sichern](#dateien-sichern), das übrige muss separat bereitstehen. Die folgenden Befehle gelten für die oben eingerichtete Compose-Installation:

```sh
docker compose stop web
umask 077
backup_datei="leetnet-$(date +%Y%m%d-%H%M%S).dump"
( set -o noclobber; docker compose exec -T db sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-acl' > "$backup_datei" ) && test -s "$backup_datei"
```

Nur nach erfolgreicher Sicherung fortfahren. Zum Prüfen oder Wiederherstellen zunächst eine **neue, leere** Datenbank anlegen, denn `createdb` bricht ab, wenn der Name schon existiert. Die laufende Datenbank wird dadurch nicht überschrieben. Für die Validierung müssen die zur Sicherung passenden Migrationsdateien vorhanden sein.

```sh
docker compose exec -T db sh -c 'exec createdb -U "$POSTGRES_USER" leetnet_restore_test'
docker compose exec -T db sh -c 'exec pg_restore --single-transaction --exit-on-error --no-owner --no-acl -U "$POSTGRES_USER" -d leetnet_restore_test' < "$backup_datei"
docker compose run --no-deps --rm -e 'FLYWAY_URL=jdbc:postgresql://db:5432/leetnet_restore_test' flyway validate
docker compose exec -T db sh -c 'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d leetnet_restore_test -c "SELECT a.nickname, g.name FROM accounts a JOIN group_memberships m ON m.account_id = a.id JOIN groups g ON g.id = m.group_id ORDER BY a.nickname, g.name"'
```

Ist die Wiederherstellung geprüft und soll diese Datenbank verwendet werden, denselben Namen in der Compose-Konfiguration setzen und die Installation erneut starten. Das ursprüngliche Datenbankvolume und die ursprüngliche Datenbank bleiben dabei erhalten.

```sh
export LEETNET_DB_NAME=leetnet_restore_test
docker compose up --pull never --no-build -d
```

### Dateien sichern

Bei gestoppter Webapp **zuerst die Datenbank, dann das Speicherverzeichnis** sichern. So hat jede Datei der gesicherten Datenbank auch ihren Inhalt in der Dateisicherung.

```sh
docker compose run --no-deps --rm -T --entrypoint tar web -C /var/lib/leetnet/files -cf - . > "leetnet-files-$(date +%Y%m%d-%H%M%S).tar"
```

Zum Wiederherstellen das Archiv in ein leeres Speicherverzeichnis bzw. Volume zurückspielen, bevor die Webapp startet:

```sh
docker compose run --no-deps --rm -T --entrypoint tar web -C /var/lib/leetnet/files -xf - < leetnet-files-<Zeitstempel>.tar
```

Bei einem Bind-Mount lässt sich das Verzeichnis auch mit den Mitteln des NAS sichern. Passen Datenbank und Dateien nicht zum selben Zeitpunkt, gilt: Teildateien ohne Upload-Sitzung und Inhalte ohne Datei-Eintrag erscheinen nicht im Katalog. Teildateien gibt der Server beim nächsten Start frei. Inhalte ohne Datei-Eintrag bleiben liegen und lassen sich nach einem Abgleich von Hand löschen. Ein Eintrag ohne Inhalt antwortet beim Download mit 404 (Meldung im Serverlog). Eine Upload-Sitzung, deren Teildatei fehlt oder kürzer ist als vermerkt, wird beim Fortsetzen verworfen.
