# Leetnet – Technische Notizen

Arbeitsdokument für die Entwicklung: Befehle, Konfiguration, Architektur, Datenmodell, Sicherung und Tests. Bis Schritt 0.8-16 werden technische Änderungen hier festgehalten statt in der README; 0.8-16 gliedert diesen Inhalt in `docs/` neu.

Leetnet ist eine lokal betriebene Webapp für LAN-Partys. Features, Versionen und Abnahmen stehen im [Produktplan](../Leetnet-Produktplan.md). Die Implementierung folgt dem [Arbeitsplan](../Leetnet-Arbeitsplan.md). Die [Entwicklungsregeln](../AGENTS.md) beschreiben die Zuständigkeiten von Frontend, Fachlogik und Backend. Claude Code liest sie über [CLAUDE.md](../CLAUDE.md); ein Arbeitsplan-Schritt wird dort mit `/schritt <ID>` beauftragt.

## Lokal entwickeln

Du benötigst Node.js 24, npm, Bash und Docker Compose ab 2.33.1. Starte im Projektverzeichnis.

```sh
npm ci
npm run dev
```

`npm run dev` startet PostgreSQL im separaten Compose-Projekt `leetnet-dev`, führt Flyway aus und richtet beim ersten Start das Admin-Konto ein. Öffne `http://127.0.0.1:3000` und melde dich mit dem Nickname **Admin** und dem Passwort **Admin** an. Der Entwicklungsserver und die Datenbank sind über die Loopback-Adresse erreichbar. Next.js und Socket.IO laufen in einem Prozess ([Live-Verbindungen](#live-verbindungen-socketio)): Seiten und Komponenten laden heiß nach, Änderungen am Servereinstieg und an `src/server/realtime/` gelten erst nach einem Neustart von `npm run dev`.

Mit `LEETNET_DEV_ADMIN_PASSWORD` kannst du für eine neue Entwicklungsdatenbank ein eigenes Startpasswort setzen. `LEETNET_DEV_PROJECT` erlaubt eine getrennte Entwicklungsinstallation; ihr Standardwert ist `leetnet-dev`. Die Entwicklungsdatenbank bleibt beim Beenden von Next.js erhalten. Bei späteren Starts gilt das zuletzt gespeicherte Passwort.

## Compose im LAN

Ausrichter installieren Leetnet aus einem Release mit dem Befehl `leetnet` ([Anleitung](installation.md)). Aus dem Quellcode baut man den Stack mit `compose.yaml` und dem Zusatz `compose.build.yaml`:

```sh
export LEETNET_DB_PASSWORD='<eigenes Datenbankpasswort>'
export LEETNET_ADMIN_PASSWORD='<eigenes Admin-Startpasswort>'
docker compose -f compose.yaml -f compose.build.yaml pull db flyway
docker compose -f compose.yaml -f compose.build.yaml build web
docker compose -f compose.yaml -f compose.build.yaml up --pull never -d
```

`compose.yaml` ist der Stack einer Installation: `db`, die Migrationen (`flyway`), die Erstinitialisierung (`initialize`) und `web`; die letzten beiden verwenden dasselbe Web-Image (`node build/initialize.mjs` bzw. `node build/server.mjs`). `compose.build.yaml` baut das Web-Image aus dem Quellcode und bindet `db/migrations/` in das offizielle Flyway-Image ein. Compose wartet auf PostgreSQL, die Migrationen und die Erstinitialisierung, bevor die Webapp startet. Scheitert ein Schritt, bleibt die Webapp gestoppt; `docker compose logs flyway initialize` zeigt die Ursache. `db` und `web` starten nach einem Neustart des Rechners wieder (`restart: unless-stopped`).

Die Webapp ist unter `http://<Server-LAN-IP>:3000` erreichbar. `LEETNET_WEB_PORT` ändert den Hostport; `LEETNET_WEB_BIND_ADDRESS` kann die Bindung auf eine bestimmte Hostadresse einschränken. Der Datenbankport ist im regulären Compose-Start nicht veröffentlicht. Das PostgreSQL-Volume und das Dateivolume `files_data` bleiben bei `docker compose down` erhalten. Wo die Dateien liegen, beschreibt [Dateispeicher und Übertragung](#dateispeicher-und-übertragung).

### Releases

`bash scripts/release.sh <major.minor.patch>` baut für amd64 die Images `ghcr.io/wrth1337/leetnet-web` und `leetnet-migrate` ([`Dockerfile.migrate`](../Dockerfile.migrate): Flyway mit eingebauten Migrationen) und legt in `dist/` die beiden Archive `leetnet-<version>.tar.gz` und `leetnet-<version>-offline-amd64.tar.gz` (mit `images.tar`) samt `.sha256` ab. Ihr Ordner `leetnet/` enthält den Befehl [`release/leetnet`](../release/leetnet), eine `compose.yaml` mit festen Image-Namen und die Datei `VERSION`. `--push` veröffentlicht die Images; `LEETNET_IMAGE_PREFIX` und `LEETNET_DIST_DIR` dienen Tests. Ein Git-Tag `v<version>` startet den Workflow [`release.yml`](../.github/workflows/release.yml): `check`, Integrations- und Systemtests, dann Images veröffentlichen und die Archive an ein GitHub-Release hängen. Die GHCR-Pakete müssen einmalig auf öffentlich gestellt werden.

Der Befehl kennt zusätzlich `LEETNET_RELEASE_API` (Quelle von `leetnet update`, Vorgabe `https://api.github.com/repos/wrth1337/leetnet`) und `LEETNET_LINK_PATH` (Ort des Links, Vorgabe `/usr/local/bin/leetnet`), beide für Tests. [`tests/unit/leetnet-command.test.ts`](../tests/unit/leetnet-command.test.ts) prüft ihn mit nachgebildetem Docker, [`tests/system/release-install.test.ts`](../tests/system/release-install.test.ts) spielt Installation, Anmeldung, Sicherung, Wiederherstellung und Update aus dem Offline-Archiv auf einem frischen Rechner durch: einem privilegierten Container ohne Netzwerk mit Debian 13 und eigenem Docker ([`tests/fixtures/install-host/`](../tests/fixtures/install-host/Dockerfile)). Die Release-Archive kommen wie von einem USB-Stick hinein. Das Image `leetnet-test-install-host` braucht beim ersten Bauen Internet und bleibt danach erhalten; der Testrechner muss privilegierte Container erlauben.

Die `compose.yaml` verzichtet auf `:?` innerhalb eines Rückfalls wie `${NEU:-${ALT:?}}`: Compose 2.26 (Debian 13) meldet den Wert dann als fehlend, obwohl `NEU` gesetzt ist.

## Produktionsbuild starten

Richte die Datenbank mit deinem eigenen Admin-Startpasswort ein und starte dann den Build. [PostgreSQL und Migrationen](#postgresql-und-migrationen) `LEETNET_FILES_DIR` nennt ein vorhandenes, beschreibbares Verzeichnis für die Dateiablage ([Dateispeicher](#dateispeicher-und-übertragung)).

```sh
npm run build
LEETNET_FILES_DIR=/pfad/zum/dateispeicher npm run start
```

Die Startseite ist unter `http://localhost:3000` erreichbar.
`npm run build` erzeugt den Next.js-Build unter `.next/` und den gebündelten Servereinstieg `build/server.mjs`; `npm run start` startet diesen Server. Er braucht daneben `node_modules/`, `public/` und `next.config.mjs`, so liegt er auch im Docker-Image. Mit `PORT` oder `npm run start -- --port 3001` lässt sich der Port ändern; `--hostname 127.0.0.1` beschränkt den lokalen Server auf Loopback.

`src/app/` enthält die Next.js-Einstiege, `src/ui/` die Darstellung und `src/server/` die Anmeldung, die Sitzungsverwaltung und den Datenbankzugriff.

Die geschützte Seite `/account` („Mein Konto“) zeigt oben eine Profilkarte mit Initialen-Avatar, Nickname, Namen, Konto-ID (mit Kopierknopf) und Gruppen als Chips; Admins sehen zusätzlich ein Admin-Kennzeichen und einen Link zur Verwaltung. Darunter stehen die Karten „Profil“, „Darstellung“, „Benachrichtigungen“, „Sicherheit“ und „Sitzung“ (auf breiten Bildschirmen zweispaltig); Rückmeldungen erscheinen in der jeweiligen Karte. Sitzungen laufen 24 Stunden nach ihrer letzten Nutzung ab (siehe „Datenmodell und Login“). Beim Abmelden widerruft Leetnet die aktuelle Sitzung in PostgreSQL. In der Karte „Profil“ ändern Teilnehmer ihren Nickname (1 bis 32 Zeichen; ein belegter Name wird mit Hinweis abgewiesen und der bisherige Login gilt weiter) und in der Karte „Sicherheit“ ihr Passwort (8 bis 128 Zeichen, das aktuelle Passwort ist nötig; andere Sitzungen enden, die aktuelle bleibt). Ein neuer Nickname gilt ab der nächsten Anmeldung; Konto-ID, Gruppen und Sitzungen bleiben unverändert ([Nickname](../src/app/account/nickname/route.ts), [Passwort](../src/app/account/password/route.ts), [Anwendungsfall](../src/server/accounts/settings.ts)). Gestaltung und Tokens legt das Designsystem [„Klar“](design-system.md) fest; es ist die Grundlage jeder neuen Oberfläche. Das gemeinsame Seitengerüst und die Formularbausteine verwenden die Basis-Stylesheets unter `src/ui/skins/base/` (Layout und Struktur, nur Design-Tokens; nach Feature aufgeteilt in `tokens.css` mit den Skalen für alle Skins, `shell.css`, `forms.css`, `components.css`, `content.css`, `admin.css`, `chat.css` und `files.css`, die [`layout.tsx`](../src/app/layout.tsx) in dieser Reihenfolge lädt, weil die Kaskade davon abhängt). Feste Farb- und Pixelwerte stehen nur in `tokens.css` und im Token-Block der Skins; `npm run check:styles` ([Prüfung](../scripts/check-styles.mjs), Teil von `npm run check`) weist sie anderswo ab. Darüber liegt der Skin des Kontos (`src/ui/skins/<id>.css`, registriert in `src/domain/skins.ts`). Jedes Konto wählt seinen Skin in der Karte „Darstellung“ (kleine Vorschau je Skin, die Wahl wirkt und wird sofort gespeichert; die Vorschau nutzt die Tokens des Skins über `data-skin` am Vorschau-Element, daher gelten Skin-Selektoren als `[data-skin='<id>']`); die Wahl liegt in `accounts.skin` ([Route](../src/app/account/skin/route.ts)), der Server setzt `data-skin` am `<html>`-Element. Ohne Wahl und für Abgemeldete gilt der Standard-Skin `catppuccin-mocha` (modern, abgerundet, Schrift Inter); `cs16` (CS 1.6), `mmo` (MMO: dunkler Stein, Goldrahmen, roter Primärknopf; Überschriften in Marcellus) und `rts` (RTS: Schiefer, Eisenkanten mit Nieten, blauer Primärknopf; Überschriften in Cinzel) sind in „Mein Konto“ wählbar. Ein neuer Skin ist eine CSS-Datei mit allen Skin-Tokens aus `docs/design-system.md` (dort als weitere Spalte) plus ein Eintrag in der Registry. Die Schriften liegen mit ihren Lizenzen unter `public/fonts/` und werden lokal ausgeliefert. Die Farben des Skins „Catppuccin Mocha“ stammen aus der [Catppuccin-Mocha-Palette](https://catppuccin.com/palette/) (MIT-Lizenz, Copyright © Catppuccin); die Schriften Inter, Marcellus und Cinzel stehen unter der SIL Open Font License 1.1. Alle Icons stammen aus dem zentralen Modul `src/ui/icons.tsx` und sind Formen aus [Lucide](https://lucide.dev) (ISC-Lizenz, Text unter `public/third-party/lucide-LICENSE.txt`); Größe und Strichstärke kommen aus den Skin-Tokens `--icon-md` und `--icon-stroke`. Icon-Knöpfe (`IconButton`, `IconLink` in `src/ui/components/button.tsx`) behalten ihren zugänglichen Namen und zeigen denselben Text als Tooltip bei Hover und Tastaturfokus.

Die gemeinsamen Bausteine liegen unter `src/ui/components/` (Knopf, Feld, Select, Schalter, Segment-Auswahl, Chip, Badge, Statuspunkt, Avatar, Tabs, Menü, Zeilenmenü und Filtermenü, Listenzeile, Detailpanel, Dialog, Meldung, Toast, leerer Zustand, Ladeplatzhalter), ihre Darstellung in `src/ui/skins/base/components.css`. Die **Komponenten-Galerie** zeigt jeden Baustein in jedem Skin: Verwaltung → „Komponenten“ (`/admin/components`, nur für Admins). Sie ist ein Entwicklungswerkzeug und erscheint nur mit `npm run dev` oder mit `LEETNET_COMPONENT_GALLERY=1` (so setzt sie der Browsertest); eine normale Installation verlinkt und liefert sie nicht (Status 404).

Jede Seite liegt im selben Rahmen ([Seitengerüst](../src/ui/components/site-shell.tsx)): links die Seitenleiste ([`app-sidebar.tsx`](../src/ui/components/app-sidebar.tsx)), daneben der Inhalt als abgesetzte Fläche. Die Leiste bleibt beim Scrollen stehen und enthält Marke und LAN-Name, die Hauptnavigation („Startseite“, für angemeldete Konten „Chat“ unter `/chat`, „Dateien“ unter `/files` und „Ankündigungen“ unter `/announcements`, dazu die Menüseiten, Unterseiten aufklappbar), für Admins den Abschnitt „Verwaltung“ und unten das Benutzermenü mit „Mein Konto“ und „Abmelden“ sowie `Powered by Leetnet`. Chat, Dateiablage und die Listen mit Detailpanel der Verwaltung (samt „Gruppen“) füllen die Fensterhöhe, ihre Spalten scrollen jeweils in sich. Die Dateiablage zeigt die für das Konto sichtbaren Kategorien und die geöffnete unter `/files/categories/<id>` ([Ansicht](../src/ui/files/files-view.tsx), [Sichtbarkeit](../src/server/files/catalog.ts)). Je Kategorie listet eine Tabelle die Dateien mit Name, Größe, Uploader und Zeitpunkt; das Zeilenmenü bietet „Herunterladen“ und „Link kopieren“ (dauerhafte Adresse `/files/<id>`). Mit Uploadrecht lädt man per Knopf oder Drag-and-drop hoch; ein Upload-Panel zeigt den Fortschritt je Datei, überträgt nacheinander und lässt abbrechen ([Warteschlange](../src/ui/files/uploads.ts)). Ein unterbrochener Upload wird verworfen, Fortsetzen folgt mit 0.3-07. Ihre Oberfläche legt der Produktplan unter „Dateiablage-Oberfläche im Einzelnen“ fest. Unter 800 px wird die Leiste zur Kopfleiste mit dem Knopf „Menü“, der sie von links einblendet (Escape und Klick außerhalb schließen); abgemeldet entfällt er, und die Kopfleiste zeigt LAN-Name und „Anmeldung“. Das Benutzermenü verwendet den gemeinsamen Baustein [`disclosure-menu.tsx`](../src/ui/components/disclosure-menu.tsx) (Pfeiltasten, Escape, Klick außerhalb). Die Ansichten der Verwaltung stehen in der Seitenleiste ([Liste](../src/ui/admin/admin-views.ts)) und haben je Ansicht eine eigene Adresse: `/admin/settings` (Einstellungen, LAN-Name), `/admin/participants`, `/admin/permissions` (Rechte), `/admin/chat-rooms` (Chaträume), `/admin/files` (Dateiablage), `/admin/pages` (Seiten) und `/admin/announcements`; `/admin` leitet auf die Einstellungen. Jede Seite prüft die Admin-Mitgliedschaft selbst ([`requireAdmin`](../src/app/admin/require-admin.ts)), die schreibenden Einstiege liegen unter `/admin/api/…`. Admin ist, wer zur Standardgruppe „Admin“ gehört; Admins haben alle globalen Rechte, auch die künftiger Features. Die Verwaltung prüft diese Mitgliedschaft bei jedem Aufruf, ein Entzug wirkt also in derselben Sitzung ([Regel](../src/domain/permissions.ts)). Für globale Gruppenaktionen genügt eine passende Freigabe in einer der aktuellen Gruppen. Die Ansichten haben denselben Kopf (Brotkrumen, Titel mit Anzahl, eine Hauptaktion; [Kopf](../src/ui/admin/admin-header.tsx)). „Teilnehmer“, „Chaträume“ und „Dateiablage“ sind Listen mit Detailpanel: Die Zeile ist ein Link, die Auswahl steht als `?id=<id>` in der Adresse, und unter 800 px ersetzt das Panel die Liste mit „Zurück“ ([Auswahl](../src/ui/components/use-list-selection.ts), [Panel](../src/ui/components/detail-panel.tsx)). „Teilnehmer“ listet alle Konten (auch Admins) mit Suche nach Name und Nickname und den Filtermenüs „Status“ und „Gruppe“ ([Ansicht](../src/ui/admin/participants-view.tsx)). Das Panel zeigt Nickname und Namen, die Gruppen als Chips, die man dort entfernt oder über „Gruppe hinzufügen“ ergänzt (dieselben Einstiege und Regeln wie unter „Gruppen“), und die Aktionen. Seiten und Ankündigungen sind Tabellen mit einem Menü „Aktionen“ je Zeile; unter 800 px werden die Zeilen der Verwaltungstabellen zu Karten mit beschrifteten Werten ([Stylesheet](../src/ui/skins/base/admin.css)). Alle Aktionen laufen in Dialogen ([Dialog-Baustein](../src/ui/components/dialog.tsx), [Dialoge](../src/ui/admin/participant-dialogs.tsx)), das Ergebnis erscheint im selben Dialog: „Teilnehmer anlegen“ (Vor- und Nachname; Leetnet vergibt Nickname und Standardpasswort, ordnet das Konto „Teilnehmer“ zu und zeigt die Zugangsdaten einmalig mit Kopierknopf), Namen bearbeiten, Passwort neu setzen (erzeugtes Passwort, einmalig angezeigt, beendet bestehende Sitzungen), Deaktivieren und Reaktivieren sowie Löschen, jeweils mit Bestätigung. Gelöscht werden nur Konten ohne eigene Inhalte (heute Seiten, Ankündigungen, Kommentare, Chatnachrichten und 1:1-Gespräche); Mitgliedschaften und Sitzungen entfallen in einer Transaktion, und ein Fremdschlüssel verhindert das Löschen auch bei gleichzeitigem Veröffentlichen. Sonst bietet der Dialog „Stattdessen deaktivieren“ an; deaktivierte Konten verlieren bestehende Sitzungen sofort. „Importieren“ neben „Teilnehmer anlegen“ (`/admin/participants/import`, [Ansicht](../src/ui/admin/participant-import-view.tsx)) legt Konten aus einer CSV-Datei oder eingefügtem Text an: Kopfzeile mit `Vorname` und `Nachname`, optional `Platz` und `Gruppen`, Trennzeichen `;` oder `,`, UTF-8, höchstens 500 Zeilen. Die Vorschau nennt je Zeile den Nickname oder den Fehler; „Anlegen“ legt in einer Transaktion alle Konten an oder keins. Die Passwörter erscheinen nur in dieser Antwort, mit gedruckten Zugangszetteln und Speichern als CSV ([Regeln](../src/domain/participant-import.ts), [Anwendungsfall](../src/server/participant-import.ts), [Einstieg](../src/app/admin/api/participants/import/route.ts)). Das eingebaute Admin-Konto und das eigene Konto lassen sich weder deaktivieren noch löschen ([Einstieg](../src/app/admin/api/participants/[id]/route.ts), [Anwendungsfall](../src/server/participants.ts), [Suche](../src/domain/participant-search.ts)). Unter „Rechte“ trennen zwei Reiter mit eigenen Adressen die Ansichten: „Übersicht“ (`/admin/permissions`, [Ansicht](../src/ui/admin/permissions-matrix.tsx)) zeigt eine Matrix Gruppen × globale Rechte mit Schaltern; sie ist die einzige Stelle, an der globale Rechte geändert werden, und jedes Recht in der [Aktionsliste](../src/domain/group-actions.ts) hat eine kurze Beschreibung. Darunter listet „Freigaben“ ([Ansicht](../src/ui/admin/resource-grants.tsx)) nur lesend je Gruppe die freigegebenen Chaträume mit „Lesen“ oder „Schreiben“ und die Dateikategorien mit „Herunterladen“ oder „Hoch- und herunterladen“ und verlinkt zur Raumverwaltung bzw. Dateiablage, wo diese Freigaben geändert werden; „Allgemein“ braucht keine, und „Admin“ zeigt „Alle Rechte“. „Gruppen“ (`/admin/permissions/groups`, [Ansicht](../src/ui/admin/groups-view.tsx)) füllt die Fensterhöhe: links die Gruppenliste (Mitgliederzahl, Kennzeichen „Standardgruppe“), rechts die gewählte Gruppe mit der Mitgliederliste (entfernen), „Umbenennen“ und „Löschen“; „Mitglieder hinzufügen“ öffnet den Dialog „Mitglieder verwalten“ ([Dialog](../src/ui/admin/members-dialog.tsx)) mit einer such- und sortierbaren Tabelle aller Konten ([Sortierung](../src/domain/participant-sort.ts)), in der man Mitglieder hinzufügt und entfernt; Gruppenliste und Mitgliederliste scrollen jeweils in ihrem Bereich, sodass der Wechsel zwischen Gruppen weder Seitenhöhe noch Scrollposition ändert. Die gewählte Gruppe steht als `?group=<id>` in der Adresse und bleibt nach dem Neuladen erhalten; in der schmalen Ansicht öffnet sie als eigene Ansicht mit „Zurück“. „Gruppe anlegen“, Umbenennen und Löschen laufen in Dialogen ([Dialoge](../src/ui/admin/group-dialogs.tsx)); Namen sind ohne Beachtung der Groß-/Kleinschreibung eindeutig. Jede Gruppe hat eine Farbe aus einer festen Palette, die man beim Anlegen und im Gruppen-Detail wählt (dort sofort gespeichert; `POST /admin/api/groups/<id>` mit `intent` `color`). Gruppen erscheinen überall als Chips in dieser Farbe mit Namen ([Baustein](../src/ui/components/group-chip.tsx)); jeder Skin setzt die Farben mit eigenen Tokens um. Das Löschen einer eigenen Gruppe nennt im Bestätigungsdialog die Mitgliederzahl und entfernt Mitgliedschaften und Freigaben in einer Transaktion; die Konten bleiben, verlieren aber Rechte, die nur diese Gruppe gewährt hat. Die Regeln stehen in [`group-protection.ts`](../src/domain/group-protection.ts): Standardgruppen sind nicht löschbar, aus „Teilnehmer“ lässt sich niemand entfernen, „Admin“ ist nicht umbenennbar und zeigt „Alle Rechte“ statt Schaltern, und das eingebaute Admin-Konto bleibt immer ihr Mitglied. Wer eine Seite bearbeiten darf, beschränkt sie im Editor unter „Lesbar für“ auf Gruppen. Lesen dürfen sie dann Admins, der Autor und Mitglieder dieser Gruppen; eine Unterseite zusätzlich nur, wer auch ihre übergeordnete Seite lesen darf ([Filter](../src/domain/page-permissions.ts), [SQL](../src/server/page-read-access.ts), von jeder Abfrage verwendet). Eine nicht lesbare Seite fehlt in Navigation, „Alle Seiten“ und Startseite und antwortet unter ihrer Adresse mit 404. Beschränkte Seiten zeigen Schloss und Gruppen-Chips unter dem Titel, in der Seitenverwaltung und unter „Rechte“ in den Freigaben. Wird die letzte Gruppe einer Seite gelöscht, ist sie wieder für alle lesbar; der Dialog „Gruppe löschen“ nennt diese Seiten vorher. Unter „Seiten“ ([Ansicht](../src/ui/admin/pages-view.tsx)) listet eine Tabelle alle Seiten mit Titel, Autor, letzter Änderung und Navigationsstatus. Admins nehmen eine Seite in die Navigation auf oder entfernen den Menüeintrag und löschen Seiten nach Bestätigung (der Menüeintrag entfällt mit; [Einstieg](../src/app/admin/api/pages/[id]/route.ts)). Eine Seite kann Unterseite einer anderen sein, es gibt genau eine Ebene ([Regel](../src/domain/page-hierarchy.ts), in PostgreSQL abgesichert). Die übergeordnete Seite wählen nur Admins im Editor der Verwaltung; eine Seite mit eigenem Menüeintrag verliert ihn dabei. Nur übergeordnete Seiten kommen in die Navigation, ihre Unterseiten lassen sich in der Seitenleiste unter ihr aufklappen und zeigen einen Brotkrumenpfad. Die Liste rückt Unterseiten ein; Menüeinträge und Unterseiten sortieren Admins mit „Nach oben“ und „Nach unten“. Beim Löschen einer übergeordneten Seite nennt die Bestätigung ihre Unterseiten, die eigenständig werden. Die Adresse `/pages/<id>` bleibt bis zum Löschen gültig. Der [Editor](../src/ui/content-editor.tsx) öffnet als eigene Seite in der Verwaltung (`/admin/pages/new`, `/admin/pages/<id>/edit`) mit Titel, Formatierungsleiste, Vorschau-Umschalter und Warnung bei ungespeicherten Änderungen; Admins bearbeiten jede Seite, Mitglieder mit dem Recht „Seiten veröffentlichen“ (`pages.publish`) nur eigene über `/pages/new` und `/pages/<id>/edit` ([Regel](../src/domain/pages.ts)). Außerhalb der Verwaltung ist er so breit wie in ihr. Nach dem ersten Speichern wechselt er, ohne neu zu laden, auf die Bearbeiten-Adresse des Beitrags. Alle angezeigten Zeiten formatiert [`time-format.ts`](../src/domain/time-format.ts) je Zweck in der Zeitzone `Europe/Berlin`. Der Text ist eine Markdown-Teilmenge (Überschriften, Listen, Links, fett/kursiv, Code), die ein eigener Parser ([`markdown.ts`](../src/domain/markdown.ts)) in einen Baum übersetzt und React ohne rohes HTML ausgibt ([Darstellung](../src/ui/markdown.tsx)); eingegebenes HTML und Links mit Schemata außer `http(s)`, `mailto` und Pfaden bleiben Text. Nackte `http(s)`-Adressen werden zu Links, nach derselben Regel wie in Chatnachrichten und Kommentaren ([`links.ts`](../src/domain/links.ts)); Satzzeichen, Anführungszeichen und eine nicht geöffnete Klammer am Ende gehören nicht dazu. Detailseite und Editor-Vorschau nutzen dieselbe Darstellung. Die Startseite zeigt je Ankündigung einen Klartext-Auszug ohne Formatierung und Links: Er wird aus dem geparsten Markdown gebildet und bei mehr als 200 Zeichen zwischen zwei Wörtern mit „…“ gekürzt ([`excerpt.ts`](../src/domain/excerpt.ts)). Zeichengrenzen zählen überall wie PostgreSQL nach Zeichen (ein Emoji ist eines, ein Zeilenumbruch auch; [`text.ts`](../src/domain/text.ts)), IDs prüft eine gemeinsame Regel ([`entity-id.ts`](../src/domain/entity-id.ts)). Unter „Ankündigungen“ ([Ansicht](../src/ui/admin/announcements-view.tsx)) stehen aktive und zurückgenommene Ankündigungen getrennt; Admins legen sie im selben Editor an und bearbeiten sie (`/admin/announcements/new`, `/admin/announcements/<id>/edit`), nehmen sie zurück, veröffentlichen sie erneut und löschen sie nach Bestätigung ([Einstieg](../src/app/admin/api/announcements/[id]/route.ts)). Im Editor legt man unter „Sichtbar für“ fest, ob eine Ankündigung für alle (Standard) oder nur für ausgewählte Gruppen gilt. Sehen dürfen sie dann Admins, der Autor und Mitglieder dieser Gruppen ([Filter](../src/domain/audience.ts), [SQL](../src/server/announcement-access.ts), von jeder Abfrage verwendet); für alle anderen fehlt sie in Listen, Kommentaren, Glocke und Zählern und antwortet mit 404. Benachrichtigt werden nur die Empfänger, auch Admins nur, wenn sie dazugehören. Jede Ankündigung zeigt ihre Empfänger als Gruppen-Chips bzw. „Alle“. Wird die letzte Empfängergruppe gelöscht, wird die Ankündigung zurückgenommen und bleibt nur für Admins und den Autor sichtbar; der Dialog „Gruppe löschen“ nennt diese Ankündigungen vorher. Mitglieder mit dem Ankündigungsrecht (etwa die Küche) nutzen weiter `/announcements/new`, `/announcements/<id>/edit` und die Detailseite `/announcements/<id>` ([Regel](../src/domain/announcements.ts)); Löschen bleibt Admins vorbehalten. Die Detailseite zeigt Titel, Status („Aktiv“ oder „Zurückgenommen“), Autor und Veröffentlichungszeit; Berechtigte haben dort eine Werkzeugleiste mit „Bearbeiten“ und „Von der Startseite nehmen“ bzw. „Wieder veröffentlichen“. Unter der Detailseite kommentiert jedes angemeldete Konto aktive Ankündigungen (Text mit 1 bis 1000 Zeichen, `http(s)`-Adressen werden zu Links). Eigene Kommentare kann man nach Bestätigung löschen, Admins und Mitglieder mit dem Ankündigungsrecht jeden; zurückgenommene Ankündigungen zeigen ihre Kommentare weiter, nehmen aber keine neuen an ([Regeln](../src/domain/comments.ts), [Anwendungsfall](../src/server/comments.ts), [Einstieg](../src/app/announcements/[id]/comments/route.ts), [Ansicht](../src/ui/comments/comment-section.tsx)). „Ankündigungen“ (`/announcements`, [Ansicht](../src/ui/announcements/announcement-overview.tsx)), erreichbar über die Seitenleiste und über „Alle Ankündigungen“ auf der Startseite, listet alle aktiven Ankündigungen, die neueste oben; „Weitere laden“ holt je 20 ältere über `/announcements/list?before=<cursor>` (Cursor aus Veröffentlichungszeit und ID, [Abfrage](../src/server/announcements.ts)). Die Startseite zeigt angemeldeten Konten ([Ansicht](../src/ui/home/home-overview.tsx)) die fünf neuesten aktiven Ankündigungen mit Kommentarzahl, bis zu fünf Chats mit Ungelesenem und die Seiten der Navigation; Admins sehen darüber Kennzahlen der Verwaltung, die der Server nur ihnen liefert ([Kennzahlen](../src/server/admin-overview.ts)). Jeder Abschnitt lädt für sich, ein Ladefehler betrifft nur ihn. Sie führt auch zu den übrigen Einstiegen: „Alle Seiten“ (`/pages/all`, [Ansicht](../src/ui/page-list.tsx)) listet für jedes angemeldete Konto sämtliche Seiten nach Titel und kennzeichnet eigene; mit `pages.publish` steht daneben „Seite verfassen“, mit dem Ankündigungsrecht „Ankündigung verfassen“, mit dem Recht zum Bearbeiten „Zurückgenommene“ (`/announcements/withdrawn`, [Ansicht](../src/ui/withdrawn-announcements.tsx); ohne das Recht 403), von dort lässt sich eine Ankündigung öffnen und wieder veröffentlichen. Gespeichert wird über `/pages` und `/pages/<id>/update` bzw. `/announcements/create` und `/announcements/<id>/update` ([gemeinsamer Ablauf](../src/app/content-http.ts)). Frühere Adressen `/posts/<id>` leiten nach der Anmeldung dauerhaft (308) auf `/pages/<id>` bzw. `/announcements/<id>` weiter ([Weiterleitung](../src/app/posts/[id]/page.tsx)). Änderungen gelten bei der nächsten Anfrage, weil die Sitzung Gruppen und Freigaben live liest ([Einstiege](../src/app/admin/api/groups/route.ts), [Anwendungsfall](../src/server/group-management.ts), [Aktionsliste](../src/domain/group-actions.ts)).

In der Verwaltung können Admins den Namen der LAN-Party ändern. Neue Installationen heißen zunächst `Leetnet`, eine vor der Umbenennung eingerichtete Datenbank behält ihren gespeicherten Namen (auch `LANtern`); der gespeicherte Name erscheint für alle Besucher in der Seitenleiste, auf der Startseite und im Browsertitel. Unten in der Leiste steht `Powered by Leetnet`. Jede Seite setzt davor ihren eigenen Browsertitel, etwa `Mein Konto – ColdOak LAN`; die Startseite zeigt den Namen allein. Unbekannte Adressen (404), fehlender Zugriff (403) und Serverfehler haben eigene Seiten mit Rückweg zur Startseite. Für den 403-Status ist in `next.config.mjs` die experimentelle Next.js-Option `authInterrupts` aktiviert.

## Sprachen

Die Oberfläche gibt es auf Deutsch (`de`, Formate nach `de-DE`) und amerikanischem Englisch (`en`, `en-US`), in beiden Sprachen mit der Zeitzone Europe/Berlin. Das Verhalten steht im Produktplan unter „Sprachen im Einzelnen“. Übersetzt sind bisher Anmeldung, Seitenleiste mit Benutzermenü, Status- und Fehlerseiten, „Mein Konto“, die Funktionsschalter, die Sprachwahl, Chat samt Glocke, Toasts und Startseitenabschnitt (Textmodule `chat`, `notifications`), die Dateiablage mit Upload-Panel, Servermeldungen und Download-Absagen (Textmodul `files`) die Verwaltung der Einstellungen, Teilnehmer und Rechte samt Verwaltungsrahmen (Textmodul `admin`, Formen und Namen der Farben in `common`) und die Verwaltung der Chaträume, Dateiablage, Seiten und Ankündigungen samt ihren Routen (Textmodul `adminContent`) die Seiten, Ankündigungen mit Kommentaren, der gemeinsame Editor, Startseite und Profil (Textmodule `content`, `home`; die Komponentengalerie in `gallery`) und alle Zeit- und Größenangaben sowie das Programm (Textmodul `schedule`) und die Turniere (Textmodule `tournaments` mit den Bezeichnungen der Fachregeln, `tournamentsView`, `tournamentsBracket`, `tournamentsPlay`, `tournamentsTeams`, `tournamentsServer`). Damit ist die Oberfläche vollständig übersetzt: `eslint-rules/untranslated-files.json` ist leer und bleibt als Liste für künftige Ausnahmen bestehen. Die Fachregeln der Turniere (`src/domain/tournament*.ts`) liefern keine festen Texte mehr, sondern verlangen `texts.tournaments` (`formatLabel`, `stateLabel`, `roundKeyLabel`, `placementLabel`, `settledPlaces`, `describeMatches`, `tournamentScheduleItems` u. a.). Namen in Fragen der Dialoge setzt `boldValues` (`src/ui/i18n/template.tsx`) an die Stellen `{0}`, `{1}` des Textes. Eine Zeit der Rangliste nimmt `m:ss,hh` und `m:ss.hh` an und wird in der Schreibweise der Sprache angezeigt. Die Gruppen als Leser einer Seite oder Ankündigung kommen mit `defaultName` aus der Abfrage und werden mit `labelGroupTags` (`src/server/groups.ts`) in der Sprache des Betrachters benannt. Der Download-Einstieg außerhalb von Next.js (`src/server/files/download.ts`) bestimmt die Sprache seiner Klartext-Absagen selbst (Konto, Cookie, `Accept-Language`). Socket-Ereignisse des Chats tragen nur Codes (`SendRejection`); die Oberfläche übersetzt sie mit `rejectionReason(texts.chat, code)` aus `src/ui/chat/send-message.ts`.

### Welche Sprache gilt

Konto (`accounts.language`) → Cookie `leetnet-language` (ersatzweise der alte Cookie `lantern-language`, den die nächste gespeicherte Wahl löscht) → erste unterstützte Sprache aus `Accept-Language` → Deutsch. Die Regel steht in `resolveLanguage` (`src/domain/i18n/languages.ts`), angewendet wird sie nur in `src/app/language-http.ts`. `POST /language` (`language=de|en`) speichert die Wahl am Konto, falls angemeldet, und setzt immer den Cookie (ein Jahr, `SameSite=Lax`). Bei der Anmeldung übernimmt ein Konto ohne Wahl die des Cookies; hat es eine, wird der Cookie auf diese gesetzt.

### Texte

- Je Bereich zwei Dateien: `src/domain/i18n/texts/<bereich>.de.ts` und `<bereich>.en.ts`, beide mit einem Export namens `<bereich>`, zusammengesetzt in `src/domain/i18n/texts-de.ts` und `texts-en.ts`; ein neues Modul trägt sich in beide ein. Deutsch ist die Quelle; Englisch ist mit `typeof` der deutschen Datei typisiert, deshalb scheitert `npm run typecheck` bei fehlenden oder überzähligen Schlüsseln und falschen Parametern.
- Gelesen wird immer über `textsFor` aus `src/domain/i18n/texts.ts`. Server und Tests halten beide Sprachen (`texts-server.ts`), der Browser nur die der Seite: Für den Browser-Build wählt `imports` in `package.json` (`#texts`) das leere Register `texts-browser.ts`, das der `LanguageProvider` mit dem Paket der Sprache füllt. Client-Code darf deshalb weder `texts-de.ts` noch `texts-en.ts` importieren (außer `src/ui/i18n/german-texts.tsx` und `english-texts.tsx`) und kein `textsFor` der anderen Sprache verlangen oder auf Modulebene aufrufen.
- Schlüssel in camelCase, benannt nach der Bedeutung (`login.submit`, nicht `login.blueButton`). Texte mit Werten sind Funktionen (`homeLink: (partyName: string) => string`), Pluralformen `{ one, other }` mit `plural(language, count, …)` aus `src/domain/i18n/plural.ts`. Sätze werden nie aus Bruchstücken zusammengesetzt.
- Server-Komponenten: `currentTexts()` bzw. `currentLanguage()` aus `src/app/language-http.ts`. Route-Handler, die über `withSignedInAccount` (`route-http.ts`) laufen, bekommen die Texte als zweiten Parameter von `work(account, texts)`; `options.failed` darf eine Funktion `(texts) => string` sein. Ohne Rahmen bestimmt `requestLanguage(request, account?)` die Sprache, ohne die Sitzung ein zweites Mal zu lesen. Client-Komponenten: `useTexts()` bzw. `useLanguage()` aus `src/ui/i18n/language-provider.tsx`. Server-Module und Fachregeln bekommen die Sprache als ersten Parameter.
- Formatierer (`time-format.ts`, `file-size.ts`, `transfer-progress.ts`, `schedule.ts`) verlangen die Sprache als ersten Parameter. Zum Vergleichen und Gruppieren nach Tagen dient `calendarDayKey`, nie ein angezeigter Text.
- Namen und Beschreibungen der abschaltbaren Funktionen und ihrer Teile stehen im Textmodul `features` (`items`, `parts`), die Namen der Verwaltungsansichten in `navigation.admin`; `adminViewLabel(language, key)` in `src/ui/admin/admin-views.ts` liest sie. `features.ts` und `admin-views.ts` halten nur Schlüssel, Adressen und Symbole. Statusseiten und Seitentitel (`status-titles.ts`, `feature-off.tsx`) kommen aus dem Modul `status` bzw. `features`.
- Harness-Check: Die ESLint-Regel `leetnet/no-untranslated-text` (`eslint-rules/no-untranslated-text.mjs`) meldet in `src/ui/` und `src/app/` Text in JSX, Zeichenketten in Textattributen (`aria-label`, `title`, `placeholder`, `alt`, `label`, `help` …) und satzartige Zeichenketten. Ausgenommen sind Klassen, Schlüssel, Pfade, Importe, `console`-Ausgaben, `new Error(…)` und die `log`-Option der Route-Handler. Eine begründete Ausnahme steht als `// eslint-disable-next-line leetnet/no-untranslated-text -- Grund` im Code; ein Harness-Test verlangt den Grund. Dateien, deren Texte noch nicht übersetzt sind, stehen in `eslint-rules/untranslated-files.json` (Regel dort aus). Jeder Übersetzungsschritt streicht seine Dateien; der Harness-Test `tests/harness.test.mjs` scheitert, wenn eine gelistete Datei sauber ist, nicht mehr existiert oder die Liste nicht sortiert ist. Am Ende von 0.8-07a ist die Liste leer.
- Systemgruppen: `groups.default_name` (V036) trägt das Kennzeichen „Standardname“. Es gilt für die Admingruppe immer und für die Teilnehmergruppe, bis sie umbenannt wird (`renameGroup` setzt es zurück). Welche der beiden Gruppen gemeint ist, sagt die Installation, nie der Name; `defaultNameSql` (`src/server/groups.ts`) liefert `admin`, `participants` oder `NULL`. Angezeigt wird `groupLabel`/`labelGroups` (`src/domain/group-name.ts`), das auch nach dem angezeigten Namen sortiert. `listManagedGroups(language)`, `listGroupTags(language)`, `readProfile(language, id)` und die Gruppenliste in „Mein Konto“ liefern den angezeigten Namen; Seiten- und Ankündigungsleser sowie Kategorie- und Raumfreigaben folgen mit 0.8-06a und 0.8-07. Neue und umbenannte Gruppen dürfen keinen Systemnamen einer Sprache tragen (`isReservedGroupName`, Antwort 409). Der CSV-Import erkennt Spalten und Standardgruppen unter dem Namen beider Sprachen.
- Der Systemraum „Allgemein“ (`chat_rooms.is_system`) erscheint als `roomLabel(language, room)` (`src/domain/room-name.ts`, Text `common.systemRoomName`); `listChats`, `loadRoom`, `readSystemRoom` und `listManagedRooms` verlangen die Sprache. Der gespeicherte Name bleibt Deutsch. Andere Räume dürfen „Allgemein“ und „General“ in keiner Schreibweise tragen (`isReservedRoomName`, Antwort 409 beim Anlegen und Umbenennen).
- `tests/unit/i18n.test.ts` verlangt, dass kein englischer Text leer ist oder dem deutschen gleicht; gleichlautende Begriffe stehen dort in einer Liste.

### Glossar

Deutsch duzt, Englisch sagt „you“, Knöpfe und Überschriften in Satzschreibung, US-Schreibung.

| Deutsch | Englisch |
| --- | --- |
| Teilnehmer | Participant |
| Verwaltung | Admin |
| Mein Konto | My account |
| Anmelden / Abmelden | Sign in / Sign out |
| Anmeldung (Karte, Link) | Sign in |
| Startseite | Home |
| Ankündigung | Announcement |
| Dateien | Files |
| Dateiablage | File storage |
| Programm | Schedule |
| Turnier | Tournament |
| Seiten / Unterseiten | Pages / Subpages |
| Einstellungen | Settings |
| Gruppen und Rechte | Groups and permissions |
| Rechte | Permissions |
| Chatraum | Chat room |
| Direktnachricht | Direct message |
| Spitzname | Nickname |
| Platz | Seat |
| Funktionen | Features |
| Benachrichtigungen | Notifications |
| Komponenten | Components |

## Live-Verbindungen (Socket.IO)

Ein Node-Prozess bedient HTTP und Socket.IO am selben Port. Der [Servereinstieg](../src/server/main.ts) startet Next.js und hängt Socket.IO unter `/socket.io` an denselben HTTP-Server. Entwicklung, Testläufe, `npm run start` und Compose verwenden diesen Einstieg, den [esbuild](../scripts/build-server.mjs) nach `build/server.mjs` bündelt. Weil Next.js einen eigenen Servereinstieg nicht zusammen mit `output: 'standalone'` unterstützt, enthält das Web-Image die Produktionsabhängigkeiten in `node_modules/`.

- **Anmeldung** ([Socket-Einstieg](../src/server/realtime/socket-server.ts)): Beim Verbindungsaufbau liest der Server die vorhandene Sitzung aus dem Cookie. Ohne gültige Sitzung eines aktiven Kontos wird die Verbindung mit `unauthorized` abgewiesen, bei einem Datenbankfehler mit `unavailable`. Nur bei `unauthorized` gibt der [Client](../src/ui/realtime/connection.tsx) auf und zeigt „Abgemeldet – bitte neu anmelden“ mit Link zur Anmeldung.
- **Origin**: Es gilt dieselbe [Regel](../src/domain/same-origin.ts) wie für schreibende HTTP-Anfragen. Verbindungen mit fremder oder fehlender Origin werden abgewiesen. Der Client verbindet sich nur per WebSocket, weil Browser dabei immer die Origin senden. Ein vorgeschalteter Proxy muss WebSockets und den `Host`-Header durchreichen und bei TLS `X-Forwarded-Proto` setzen.
- **Verteiler** ([Namen](../src/server/realtime/channels.ts)): Der Server ordnet jede Verbindung den Verteilern ihres Kontos, ihrer Sitzung und der lesbaren Räume zu. 1:1-Gespräche haben keinen eigenen Verteiler; ihre Nachrichten gehen an die Konto-Verteiler der beiden Teilnehmer. Mit `chat:join` kommt ein später entstandener Raum dazu; die [Chatrechte](../src/domain/chat-permissions.ts) gelten auch dort, und ein unbekannter Raum sieht wie ein verbotener aus.
- **Von HTTP zu offenen Verbindungen** ([Hub](../src/server/realtime/hub.ts)): Der Socket-Server hinterlegt sich prozessweit. Anwendungsfälle rufen nach dem Commit `publishToRoom`, `publishToAll`, `publishToAccount` (z. B. nach Rechte- oder Favoritenänderungen) oder `closeSession` auf. Die Hinweise `notifications:changed` und `tournaments:changed` an alle bündelt der Hub ([Regel](../src/domain/signal-bundling.ts)): Der erste geht sofort hinaus, alle weiteren innerhalb von 500 ms werden zu einem am Ende des Fensters. Die Zustellung kann ausfallen, ohne den Anwendungsfall scheitern zu lassen; PostgreSQL bleibt maßgeblich. Das setzt genau einen Webprozess voraus.
- **Client** ([Verbindung](../src/ui/realtime/connection.tsx)): Jeder Tab eines angemeldeten Kontos hält eine Verbindung, die Glocke, Chat und Dateiablage teilen; sie liegt im [Root-Layout](../src/app/layout.tsx) und bleibt beim Wechsel zwischen Seiten bestehen. Der Chat zeigt im Gesprächskopf „Verbunden“, „Verbinde …“ oder „Getrennt – neuer Versuch …“. Nach einem abgeschlossenen Upload und nach Änderungen an Kategorien oder ihren Freigaben erhalten alle Verbindungen `files:changed` ohne Inhalt, nach Änderungen an Gruppenmitgliedschaften die betroffenen Konten; die Dateiablage lädt dann (und nach jedem Verbindungsaufbau) neu, was das Konto sehen darf.

Nach dem Anlegen, Umbenennen, Freigeben oder Löschen eines Raums erhalten alle Verbindungen `chat:rooms` ohne Inhalt. Jeder Client lädt seine Chatliste neu und tritt neu hinzugekommenen Räumen mit `chat:join` bei.

Turnierpunkte im Programm werden bei jedem Lesen aus den Turnieren gebildet ([Regel](../src/domain/tournament-programme.ts)) und nicht in `schedule_items` gespeichert. Ein offenes Programm lädt deshalb nach `schedule:changed` und nach `tournaments:changed` neu. „Deine Spiele“ auf der Startseite und die Turniere im Profil kommen ebenfalls aus den vorhandenen Turniertabellen ([Regel](../src/domain/tournament-participation.ts)).

Schaltet ein Admin unter Verwaltung → Einstellungen eine Funktion ein oder aus (`POST /admin/api/features` mit `feature` und `enabled=on|off`), erhalten alle Verbindungen `features:changed` ohne Inhalt. Jeder Tab [lädt die offene Ansicht neu](../src/ui/realtime/feature-refresh.tsx), ebenso nach einem erneuten Verbindungsaufbau. Welche Funktionen es gibt und welche Teile von ihnen abhängen, steht in der [Funktionsliste](../src/domain/features.ts); ob eine an ist, beantwortet nur [`isFeatureEnabled`](../src/server/features.ts).

Wo eine ausgeschaltete Funktion geprüft wird:

| Einstieg | Prüfung | Antwort |
| --- | --- | --- |
| Seiten und Layouts | `isFeatureEnabled` am Anfang jeder Seite | [Statusseite](../src/app/feature-off.tsx) „Diese Funktion ist ausgeschaltet“ |
| HTTP | Option `feature` bzw. `part` von [`withSignedInAccount`](../src/app/route-http.ts) | `403` mit `reason: "feature-off"` |
| Socket.IO | `chat:join`, `chat:send` | `{ ok: false, error: "feature-off" }`; die Verbindung bleibt offen |
| Downloads (eigener Servereinstieg) | [`download.ts`](../src/server/files/download.ts) | Die Adresse zeigt die Statusseite; laufende Downloads werden beim Ausschalten getrennt, angefangene Uploads verworfen ([`switch-feature.ts`](../src/server/switch-feature.ts)) |
| Daten für andere Bereiche | Benachrichtigungen, Menüseiten, Turnierzeiten im Programm | Die Quelle liefert nichts |

Im Browser sagt [`useFeatures`](../src/ui/features.tsx), welche Verweise angeboten werden. Verwaltungsansichten bleiben lesbar und nennen oben den Schalter; Änderungen dort und an den Rechten der Funktion lehnt der Server ab. Einzige Ausnahme ist die Liste laufender Downloads (`GET /admin/api/downloads`), die weiter antwortet.

Offene Verbindungen folgen geänderten Rechten ([Neuberechnung](../src/server/realtime/refresh.ts)): Nach Änderungen an Räumen, Raumfreigaben oder Gruppenmitgliedschaften (auch in der Admin-Gruppe) berechnet der Server die Raumverteiler der betroffenen Verbindungen neu, bevor der Anwendungsfall antwortet. Eine Verbindung verlässt jeden Raum, den ihr Konto nicht mehr lesen darf, und tritt neu lesbaren bei; danach erhalten die betroffenen Konten `chat:rooms`. Dafür liest er die betroffenen Sitzungen und die Räume mit Freigaben je einmal, sodass die Zahl der Abfragen nicht mit der Zahl der Verbindungen wächst. Eine nach der Antwort gesendete Nachricht erreicht eine Verbindung ohne Leserecht also nicht mehr; nur eine Nachricht, die genau zwischen Commit und Neuberechnung verteilt wird, kann noch ankommen. Der Verlaufsabruf prüft das Leserecht ohnehin bei jeder Anfrage.

Endet eine Sitzung, trennt der Server ihre Verbindungen: beim Abmelden die der Sitzung, nach Passwortreset, Deaktivieren oder Löschen durch einen Admin alle des Kontos, nach der eigenen Passwortänderung alle außer der eigenen. Abgelaufene Sitzungen löscht der Server alle 60 Sekunden und trennt dabei ihre Verbindungen ([Server-Einstieg](../src/server/main.ts)); Tests verkürzen den Takt mit `LEETNET_SESSION_SWEEP_SECONDS`.

### Benachrichtigungen

Die Glocke speichert nichts: `GET /notifications` leitet „Neu“ und „Früher“ aus Inhalten, Rechten und Lesestand ab ([Anwendungsfall](../src/server/notifications.ts)). `POST /notifications/read` nimmt 1 bis 100 Einträge (`{"entries":[{"kind":"message","messageId":"…"},{"kind":"announcement","id":"…"}]}`) und bewegt den Lesestand; eine Nachricht liest ihren Raum bzw. ihr Gespräch bis zu ihr. Unbekannte und fremde Einträge werden übergangen. Über den Socket kommt nur ein Signal ohne Inhalt, worauf die Glocke neu lädt: `notifications:changed` an das Konto nach dem Lesen und an alle nach Änderungen an Ankündigungen, dazu `chat:message` eines 1:1-Gesprächs, `chat:rooms` und jeder neue Verbindungsaufbau.

Zu dem, was neu ankommt, spielt der Browser einen kurzen, mit der Web Audio API erzeugten [Ton](../src/ui/notifications/sound.ts) im Stil des Skins: nach der ersten Interaktion mit der Seite, in genau einem Tab ([Tab-Wahl](../src/domain/notifications.ts)) und höchstens einmal in 3 Sekunden je Browser. In „Mein Konto“ schaltet `POST /account/sound` (`sound=on|off`) ihn je Konto ab; `GET /notifications` liefert die Einstellung als `sound` mit, sodass sie auch in schon offenen Tabs und auf anderen Geräten gilt.

Für das Ungelesene im Chat liefert `GET /chat/unread` je lesbarem Raum (`id`) und je 1:1-Gespräch (`accountId` des Partners) die Zahl ungelesener Nachrichten. Chatliste und Seitenleiste teilen sich diesen Stand ([Provider](../src/ui/chat/unread-chats.tsx)) und laden ihn bei `chat:message`, `chat:removed`, `chat:rooms`, `notifications:changed` und jedem Verbindungsaufbau neu. Gelesen wird im Gespräch selbst: Sichtbar im Vordergrund und bis zur Nachricht gescrollt, meldet es sie über `POST /notifications/read` ([Lesen beim Scrollen](../src/ui/chat/use-read-tracking.ts)).

### Chatnachrichten

Verlauf läuft über HTTP, Senden und Live-Zustellung über Socket.IO ([Anwendungsfälle](../src/server/chat/messages.ts), [1:1-Gespräche](../src/server/chat/direct.ts)):

- `GET /chat/rooms/[id]/messages` liefert die jüngsten 20 Nachrichten in Anzeigereihenfolge und mit `?before=<Nachrichten-ID>` die 20 davor; `complete` meldet, dass nichts Älteres existiert. Ist etwas ungelesen, nennt die jüngste Seite in `firstUnreadId` die erste ungelesene Nachricht und reicht bis zu ihr zurück (mit fünf Nachrichten davor, höchstens 200). Nach einem Verbindungsabbruch holt der Client mit `?since=<älteste geladene ID>` diese und alle neueren Nachrichten (höchstens 200, gelöschte mit `body: null`); `upToDate: false` heißt, dass mehr fehlt, und der Client beginnt mit der jüngsten Seite neu. `before` und `since` zugleich ergeben 400. Sitzung und Rechte prüft der Server beim erneuten Socket.IO-Handshake. Unbekannte und nicht lesbare Räume antworten gleich mit 404. Steht der Leser am Ende des Verlaufs, behält der Browser nur die neuesten 200 Nachrichten (`historyLimit`); ältere lädt er beim Hochscrollen wieder. Beim Lesen weiter oben wird nichts verworfen.
- `GET /chat/direct/[accountId]/messages` liefert ebenso den eigenen Verlauf mit dieser Person, leer, solange es kein Gespräch gibt. Das eigene, ein unbekanntes und ein deaktiviertes Konto ohne Gespräch antworten mit 404.
- `GET /chat/people` nennt für „Neuer Chat“ alle aktiven Konten außer dem eigenen, `GET /chat/list` die Chatliste: lesbare Räume und eigene 1:1-Gespräche mit letzter Nachricht, nach letzter Aktivität (ein Raum ohne Nachricht zählt mit seinem Anlegezeitpunkt, bei Gleichstand der Name). Räume nennen in `access` die eigene Stufe (`read`, `write` oder `moderate`), damit ein geöffneter Raum nach `chat:rooms` „Nur lesen“ bzw. den Löschknopf ohne Neuladen anpasst. Reihenfolge, Suche und Vorschau regeln die [Chatlistenregeln](../src/domain/chat-list.ts).
- `PUT` und `DELETE` auf `/chat/rooms/[id]/favorite` bzw. `/chat/direct/[accountId]/favorite` setzen und entfernen den [Favoriten](../src/server/chat/favorites.ts) des eigenen Kontos. Voraussetzung ist Lesezugriff; unbekannte, nicht lesbare und noch nicht begonnene Chats antworten mit 404. Nach dem Speichern erhalten alle Verbindungen des Kontos `chat:favorites` und laden ihre Chatliste neu, die jeden Eintrag mit `favorite` kennzeichnet. Ohne Lesezugriff erscheint ein Raum samt Favorit nicht; die gespeicherte Wahl bleibt und gilt bei erneutem Zugriff wieder.
- `chat:send` mit `{ chat, clientMessageId, body }`, wobei `chat` `{ kind: 'room', id }` oder `{ kind: 'direct', accountId }` ist, prüft Sitzung und Schreibrecht, speichert den getrimmten Text (1 bis 2000 Zeichen) und verteilt ihn erst nach dem Commit als `chat:message` mit `{ chat, message }`. Die erste Nachricht an eine Person legt das Gespräch in derselben Transaktion an. Direktnachrichten gehen an alle Verbindungen der beiden Konten und nennen sie in `participantIds`. An deaktivierte Partner kann nicht gesendet werden. Die Bestätigung ist `{ ok: true, message }` oder `{ ok: false, error }` mit `invalid`, `too-long` (über 2000 Zeichen), `not-found`, `forbidden`, `rate-limited` (siehe „Missbrauchsschutz und Sicherheitsheader“) oder `unavailable`. Bei `too-long`, `not-found`, `forbidden` und `rate-limited` nennt der Chat den Grund hinter „Nicht gesendet“.
- `DELETE /chat/rooms/[id]/messages/[messageId]` entfernt als Moderation eine Raumnachricht ([Anwendungsfall](../src/server/chat/messages.ts)). Nur Admins dürfen das (sonst 403, bei nicht lesbarem Raum 404); für 1:1-Gespräche gibt es keinen Einstieg, und eine Nachricht eines anderen Chats antwortet mit 404. Die Zeile bleibt mit Absender und Zeit, der Inhalt wird gelöscht. Nach dem Speichern erhalten die Leser des Raums `chat:removed` mit `{ chat, messageId }`, zeigen „Nachricht entfernt“ und laden ihre Chatliste neu. Eine Wiederholung antwortet mit 200 und ändert nichts.
- `clientMessageId` ist eine vom Browser erzeugte UUID (Version 4). Eine Wiederholung mit derselben ID liefert die gespeicherte Nachricht, ohne sie erneut zu speichern oder zu verteilen. Der Browser führt Verlauf, Live-Nachrichten und Bestätigungen anhand der Nachrichten-ID zusammen.

### Chaträume verwalten

Unter „Verwaltung“ → „Chaträume“ (`/admin/chat-rooms`, [Ansicht](../src/ui/admin/rooms-view.tsx), [Dialoge](../src/ui/admin/room-dialogs.tsx)) legen Admins Räume an, benennen sie um, geben sie je Gruppe mit „Kein Zugriff“, „Lesen“ oder „Schreiben“ frei und löschen sie ([Anwendungsfälle](../src/server/chat/rooms.ts)). Ein neuer Raum ist bis zur ersten Freigabe nur für Admins sichtbar. „Allgemein“ ist gesperrt, und die Admin-Gruppe bekommt keine einzelnen Freigaben, weil Admins ohnehin alles dürfen. Die Löschbestätigung nennt die Nachrichtenzahl; Raum, Freigaben, Favoriten und Nachrichten verschwinden in einer Transaktion. Die Einstiege sind `POST /admin/api/rooms` (`name`) und `POST /admin/api/rooms/[id]` mit `intent` `rename` (`name`), `grant` (`groupId`, `access`) oder `delete`.

Beispiel: „Orga-Infos“ erhält für „Teilnehmer“ die Stufe „Lesen“ und für die Orga-Gruppe „Schreiben“; ein interner Orga-Raum nur eine Freigabe für die Orga.

## Dateispeicher und Übertragung

### Kategorien verwalten

Unter „Verwaltung“ → „Dateiablage“ (`/admin/files`, [Ansicht](../src/ui/admin/categories-view.tsx), [Dialoge](../src/ui/admin/category-dialogs.tsx)) legen Admins Kategorien an, benennen und sortieren sie, geben sie je Gruppe mit „Kein Zugriff“, „Herunterladen“ oder „Hoch- und herunterladen“ frei und löschen leere Kategorien ([Anwendungsfälle](../src/server/files/categories.ts)). Eine neue Kategorie ist bis zur ersten Freigabe nur für Admins sichtbar. Eine Kategorie mit Dateien lässt sich nicht löschen; offene Uploads in eine gelöschte Kategorie enden, ihr Teilspeicher wird frei. Oben stehen der von der Dateiablage belegte Speicher (Dateien und Teildateien) und der freie Speicher des Dateisystems ohne Abzug der Reserve. Die Einstiege sind `POST /admin/api/file-categories` (`name`) und `POST /admin/api/file-categories/[id]` mit `intent` `rename` (`name`), `move` (`direction`: `up` oder `down`), `grant` (`groupId`, `access`: `none`, `download` oder `upload`) oder `delete`.

### Speicherverzeichnis

`LEETNET_FILES_DIR` nennt das Verzeichnis der Dateiablage. Inhalte liegen unter `content/<Speicherkennung>`, unvollständige Uploads unter `partial/<Speicherkennung>` ([Speicher](../src/server/files/storage.ts)). Die Speicherkennung ist eine zufällige UUID; Anzeigenamen kommen in keinem Pfad vor. Beide Unterverzeichnisse müssen auf demselben Dateisystem liegen, damit ein Upload mit einem atomaren Umbenennen abgeschlossen wird. Beim Start legt der Server sie an, schreibt eine Probedatei und benennt sie um. Fehlt das Verzeichnis, ist es nicht beschreibbar oder scheitert das Umbenennen, startet er nicht und meldet `File storage is not usable (LEETNET_FILES_DIR): …`. Das Verzeichnis selbst legt er nicht an, damit ein fehlender Mount nicht unbemerkt die Platte darunter füllt.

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
| `LEETNET_FILES_DIR` | Speicherverzeichnis; erforderlich. In Compose fest `/var/lib/leetnet/files`. |
| `LEETNET_FILES_SOURCE` | Nur Compose: Volume-Name oder Pfad für das Speicherverzeichnis; standardmäßig `files_data`. |
| `LEETNET_FILES_RESERVE_MB` | Speicher, den Uploads frei lassen müssen, in MiB; standardmäßig `1024`. |
| `LEETNET_UPLOAD_CHUNK_MB` | Größte Abschnittsgröße eines Uploads in MiB (1 bis 256); standardmäßig `16`. |
| `LEETNET_UPLOAD_EXPIRY_HOURS` | Frist in Stunden (1 bis 8760), nach der ein Upload ohne neuen Abschnitt verworfen und sein Teilspeicher frei wird; standardmäßig `24`. |
| `LEETNET_UPLOAD_UNSTARTED_MINUTES` | Frist in Minuten (1 bis 525600) für Uploads, von denen noch kein Abschnitt ankam; standardmäßig `30`. |
| `LEETNET_UPLOAD_MAX_OPEN` | Höchste Zahl offener Uploads je Konto (1 bis 100); standardmäßig `3`. |
| `LEETNET_UPLOAD_ACCOUNT_SHARE_PERCENT` | Anteil des freien Speichers in Prozent (1 bis 100), den die offenen Uploads eines Kontos zusammen reservieren dürfen, sobald es mehr als einen hat; standardmäßig `25`. Ein einzelner Upload darf den ganzen verfügbaren Speicher nutzen. |
| `LEETNET_DOWNLOAD_STALL_SECONDS` | Frist in Sekunden (1 bis 3600), nach der ein großer Download ohne Fortschritt beendet wird und sein Platz frei wird; standardmäßig `60`. |
| `LEETNET_PREVIEW_MAX_MB` | Größte Bilddatei (PNG, JPEG, GIF, WebP) mit Vorschau im Katalog, in MiB (0 bis 1024); `0` zeigt keine Vorschau, standardmäßig `10`. |
| `LEETNET_DEV_FILES_DIR` | Speicherverzeichnis von `npm run dev`; standardmäßig `.leetnet-dev/files`. |

### Übertragungsweg

Uploads laufen als Next.js-Route-Handler unter `/files/uploads`, mit denselben Prüfungen wie alle schreibenden Einstiege ([Rahmen](../src/app/route-http.ts)): eigene Herkunft, Sitzung, aktives Konto. Jede Anfrage trägt höchstens einen Abschnitt, daher greifen weder Größen- noch Zeitgrenzen für die ganze Datei, und der Arbeitsspeicher bleibt konstant ([Anwendungsfälle](../src/server/files/uploads.ts)).

| Anfrage | Wirkung |
| --- | --- |
| `POST /files/uploads` mit JSON `{ categoryId, name, size, type, lastModified }` | Prüft Uploadrecht und freien Speicher, bevor Daten angenommen werden. Antwort `{ id, size, receivedBytes, chunkBytes }`. Kategorie unbekannt oder unsichtbar 404, nur Downloadrecht 403, Speicher voll 507. Zu viele offene Uploads des Kontos oder sein Speicheranteil überschritten: 409 (`too-many-uploads`, `upload-share`). |
| `PATCH /files/uploads/<id>` mit `Content-Type: application/octet-stream` und `Upload-Offset` | Speichert einen Abschnitt ab diesem Offset. Er zählt nur, wenn er vollständig ankam; sonst wird derselbe Offset erneut gesendet. Falscher Offset: 409 mit `receivedBytes`. |
| `GET /files/uploads/<id>` | Stand zum Fortsetzen. Ist der Upload schon abgeschlossen, enthält die Antwort `fileId`. |
| `POST /files/uploads/<id>/complete` | Legt die Datei an und löscht die Upload-Sitzung in einer Transaktion; Antwort `{ file: { id, url } }`. Ein erneuter Abschluss, etwa nach verlorener Antwort, nennt dieselbe Datei (`files.upload_id`). Scheitert das Speichern der Metadaten, kehrt der Inhalt in die Teildatei zurück und der Upload bleibt offen. |
| `DELETE /files/uploads/<id>` | Bricht ab und gibt den Teilspeicher frei. |

Jeder Abschnitt, jede Standabfrage und der Abschluss prüfen das aktuelle Uploadrecht; fehlt es, endet der Upload und sein Teilspeicher wird frei. Fehlerantworten sind `{ error, reason }`. Die SHA-256-Prüfsumme entsteht beim Schreiben; nach einem Neustart liest der Server sie im Hintergrund aus der Teildatei nach, während weitere Abschnitte ankommen, und der Abschluss wartet höchstens auf den Rest. Der Abschluss sperrt die Freigaben der Kategorie bis zum Commit.

Die Weboberfläche hält einen unterbrochenen Upload offen („Unterbrochen“, „Fortsetzen“) und setzt am gespeicherten Stand fort. Nach dem Neuladen listet das Upload-Panel die offenen Uploads des Kontos; dieselbe Datei (Name, Größe, Änderungszeit) setzt fort, über „Datei wählen“ der Zeile oder über „Hochladen“ in dieselbe Kategorie. Beim Start und danach im Takt von `LEETNET_SESSION_SWEEP_SECONDS` gibt der Server frei, was kein Upload mehr abschließt: Sitzungen ohne Abschnitt seit `LEETNET_UPLOAD_EXPIRY_HOURS`, noch nie begonnene schon nach `LEETNET_UPLOAD_UNSTARTED_MINUTES`, Sitzungen ohne aktuelles Uploadrecht ihres Kontos und Teildateien ohne Sitzung (älter als eine Stunde); Dateinamen, die keine Speicherkennung sind, bleiben unberührt. Fertige Inhalte löscht der Sweep nie pauschal, damit ein Start gegen eine leere oder falsche Datenbank die Ablage nicht leert. Ein Absturz zwischen Umbenennen und Commit hinterlässt den Inhalt unter `content/` mit noch offener Sitzung: Ein erneuter Abschluss holt ihn zurück, Abbrechen oder Fristablauf geben ihn frei.

Admins sehen unter Verwaltung → „Dateiablage“ → „Offene Uploads“ Konto, Datei, Größe, Fortschritt und letzte Aktivität jeder offenen Sitzung und können sie abbrechen (`POST /admin/api/uploads/<id>` mit `intent=cancel`); der Teilspeicher wird sofort frei.

Downloads bedient der [Servereinstieg](../src/server/main.ts) vor Next.js, nur für `GET` und `HEAD` auf `/files/<id>` ([Download](../src/server/files/download.ts)): gestreamt von der Platte, mit `Content-Length`, `Range` (eine Spanne: 206, bei einer Spanne außerhalb der Datei 416; mehrere oder unlesbare Bereiche werden nach RFC 9110 übergangen und mit der ganzen Datei beantwortet; passt `If-Range` nicht mehr, ebenfalls), `ETag` aus der Prüfsumme, `Last-Modified` und `Content-Disposition` mit UTF-8-Dateinamen. Jede Anfrage prüft Sitzung und aktuelle Freigabe; große Dateien belegen außerdem einen Platz des Kontos (siehe „Download-Steuerung“). Abgemeldet führt die Adresse zur Anmeldung und danach zurück; ohne Recht und bei unbekannter Datei antwortet sie mit 404 und einer Statusseite.

#### Download-Steuerung

Unter Verwaltung → „Dateiablage“ → „Downloads“ stellen Admins drei Werte ein; sie stehen in PostgreSQL (`installation`) und gelten sofort, auch für laufende Downloads. Größen sind dezimal (1 MB = 1 000 000 Bytes).

| Einstellung | Wirkung | Standard |
| --- | --- | --- |
| Gesamtbandbreite in MB/s (1 bis 10000) | Gilt für alle großen Downloads zusammen. Laufende teilen sie sich gleichmäßig; was ein langsamer Empfänger nicht abnimmt, bekommen die anderen. | 80 |
| Gleichzeitige große Downloads je Konto (1 bis 20) | Jede `GET`-Anfrage zählt, auch eine Teilanfrage mit `Range`. Darüber: 429 mit `Retry-After`. | 2 |
| Kleine Dateien: unter dieser Größe in MB (0 bis 1000000) | Solche Dateien laufen sofort, ungedrosselt und ohne Zählung; `0` zählt alle. | 50 |

Die Oberfläche fragt vor dem Start `GET /files/<id>/download-slot` und zeigt ohne freien Platz einen Hinweis, statt den Download zu beginnen. Ein Platz wird frei, sobald die Übertragung endet, die Verbindung abbricht oder sie `LEETNET_DOWNLOAD_STALL_SECONDS` lang stillsteht. Dieselbe Ansicht listet die laufenden großen Downloads (Konto, Datei, Fortschritt, Tempo, Dauer; `GET /admin/api/downloads`) und bricht einzelne ab (`POST /admin/api/downloads/<id>` mit `intent=cancel`).

Laufende Downloads enden auch, wenn ihr Anlass wegfällt: Abmelden und Ablauf beenden die Downloads dieser Sitzung, die eigene Passwortänderung die der anderen Sitzungen, Passwortreset, Deaktivieren und Löschen alle des Kontos. Nach geänderter Kategorie-Freigabe, Gruppenmitgliedschaft oder verschobener Datei prüft der Server die laufenden Downloads neu. Eine Anfrage, die dabei noch nicht antwortet, schlägt erneut nach; ändert sich dreimal hintereinander etwas, antwortet sie mit 503 und `Retry-After`. Die Buchführung liegt im Arbeitsspeicher ([Registratur](../src/server/files/running-downloads.ts)); eine Warteschlange gibt es nicht.

### Dateien verwalten und finden

Das Zeilenmenü einer Datei bietet „Umbenennen“ und „Löschen“ für Uploader (solange sie die Kategorie sehen) und Admins, „Verschieben“ nur für Admins ([Anwendungsfälle](../src/server/files/manage.ts), [Dialoge](../src/ui/files/file-dialogs.tsx)). Die Einstiege sind `POST /files/<id>/manage` mit `intent` `rename` (`name`), `move` (`categoryId`) oder `delete` ([Route](../src/app/files/[id]/manage/route.ts)); `GET` auf derselben Adresse nennt Admins die möglichen Zielkategorien und je Ziel die Gruppen, deren Zugriff sich ändert. Eine unsichtbare Datei antwortet wie eine unbekannte mit 404, eine fremde sichtbare mit 403.

Löschen entfernt erst den Katalogeintrag und dann den Inhalt. Laufende Downloads dieser Datei brechen ab: Die Verbindung endet vor der angekündigten Länge ([Registratur](../src/server/files/running-downloads.ts)). Scheitert nur das Entfernen des Inhalts, bleibt er unter `content/` liegen und der Server meldet das im Protokoll.

Die Seite liefert nur die sichtbaren Kategorien mit Dateizahl und Gesamtgröße; die Dateien lädt jede Tabelle seitenweise über `GET /files/list` ([Route](../src/app/files/list/route.ts), [Abfrage](../src/server/files/catalog.ts), [Ansicht](../src/ui/files/file-results.tsx)): `category=<id>` oder `q=<Suche>` (Teilstring ohne Groß-/Kleinschreibung über alle sichtbaren Kategorien, `%` und `_` sind gewöhnliche Zeichen), `sort` (`name`, `size`, `uploader`, `uploadedAt`), `dir`, `limit` (Standard 100, höchstens 500) und `after` (Marke der vorigen Seite). Die Antwort ist `{ files, next, total }`, `total` nur auf der ersten Seite. Bei gleichem Sortierwert entscheidet der Name, danach die ID, beide unabhängig von der Richtung aufsteigend. Das Paging ist ein Keyset aus Sortierwert, Name und ID (Standard über `files_category_idx`), neue Uploads verschieben also keine Zeile in eine andere Seite; Namen und Uploader sortieren mit der Kollation `file_name_order` (Migration `V037`), also ohne Groß-/Kleinschreibung und mit Zahlenwert („Patch 2“ vor „patch 10“). Eine Marke gehört zu genau einer Sortierung, eine fremde ergibt 400, eine unsichtbare Kategorie 404. Ändert sich im Dateibereich etwas (`files:changed`, Wiederverbindung, fertiger Upload, eigenes Umbenennen, Verschieben oder Löschen), laden die Tabellen ihre Zeilen erneut, so viele wie schon gezeigt (bis 500). Die Bildvorschau lädt die Datei über ihre eigene Adresse, also mit derselben Rechteprüfung wie ein Download.

Ein vorgeschalteter Proxy braucht nur eine Grenze für Anfragen oberhalb der Abschnittsgröße (bei nginx etwa `client_max_body_size 20m`), keine lange Zeitgrenze. Antworten sollte er nicht zwischenspeichern.

### Dateien im Chat teilen

Ein Link auf die dauerhafte Adresse `/files/<id>` unter dem Host, über den der Leser Leetnet erreicht, erscheint im Chat als Dateikarte ([Erkennung](../src/domain/file-links.ts), [Karte](../src/ui/chat/file-card.tsx)). Wer die App unter mehreren Namen erreichbar macht (IP-Adresse und Hostname), sieht Links mit dem jeweils anderen Namen als gewöhnliche Links. Die Kartendaten liefert `GET /files/cards?id=<id>` (höchstens 100 `id` je Anfrage, nur angemeldet) nach den aktuellen Freigaben: `available` mit Name, Größe und Kategorie, `forbidden` oder `missing` ([Anwendungsfall](../src/server/files/cards.ts)). „Im Chat teilen“ sendet den Link als gewöhnliche Nachricht über `chat:send` ([Dialog](../src/ui/files/share-file-dialog.tsx)).

## PostgreSQL und Migrationen

Die Compose-Dienste verwenden PostgreSQL `17.11-alpine` und die Flyway-Open-Source-CLI `11.15.0`. PostgreSQL speichert seine Daten im Compose-Volume `postgres_data`. Flyway wartet auf die Datenbank, liest die Migrationen aus `db/migrations/` (in der Release-Fassung im Image eingebaut) und beendet sich nach dem Migrationslauf. Danach richtet der einmalige Dienst `initialize` die Installation ein. Die Migrationen legen Konten, Gruppen, Mitgliedschaften, Aktionen, globale Gruppenfreigaben, den Installationsstatus und Sitzungen an. Ein Konto kann mehrere Sitzungen haben. Beim Löschen eines Kontos entfernt PostgreSQL seine Sitzungen.

Die Nickname-Spalte verwendet für `WHERE nickname = $1` und ihre Eindeutigkeitsprüfung dieselbe ICU-Kollation. `BWirth` und `bwirth` bezeichnen dasselbe Konto, Akzente bleiben unterscheidbar. Eine Umbenennung oder Deaktivierung erhält die Konto-ID und alle Zuordnungen. PostgreSQL verhindert das Löschen noch referenzierter Konten, Gruppen und Aktionen. [PostgreSQL-Kollationen](https://www.postgresql.org/docs/17/collation.html)

Der Chat (`V014__chat.sql`) speichert Räume (`chat_rooms`), Raumfreigaben je Gruppe mit der Stufe `read` oder `write` (`chat_room_grants`), 1:1-Gespräche (`direct_conversations`), Nachrichten beider Arten (`chat_messages`) und Favoriten je Konto (`chat_favorites`). Die Migration legt den Systemraum „Allgemein“ an; ein Trigger verhindert, dass er umbenannt oder gelöscht wird, und er kann keine Freigaben erhalten. Raumnamen sind ohne Groß-/Kleinschreibung eindeutig. Ein Gespräch speichert sein Kontenpaar geordnet (kleinere ID zuerst), damit jedes Paar höchstens ein Gespräch hat; es muss in derselben Transaktion seine erste Nachricht erhalten, sonst scheitert der Commit. Die vom Client vergebene Sende-ID ist je Absender eindeutig. Eine moderierte Raumnachricht verliert ihren Inhalt, behält aber Zeile, Absender und Zeitpunkt. Konten mit Nachrichten oder Gesprächen lassen sich nur deaktivieren; ein gelöschter Raum nimmt Freigaben, Favoriten und Nachrichten mit, eine gelöschte Gruppe ihre Raumfreigaben.

Docker und das Compose-Plugin müssen installiert sein. Vor dem ersten Start ein Datenbankpasswort und ein eigenes Admin-Startpasswort setzen, zum Beispiel in der Shell oder in einer nicht eingecheckten `.env`-Datei. Der erste Admin erhält den Nickname `Admin` und gehört zu den Standardgruppen `Teilnehmer` und `Admin`. Sein Passwort wird ausschließlich als gesalzener scrypt-Hash gespeichert. Bei späteren Starts wird das Startpasswort nicht erneut angewandt; ein inzwischen geändertes Passwort bleibt erhalten. `LEETNET_DB_NAME` und `LEETNET_DB_USER` sind optional und lauten standardmäßig `lantern` (der frühere Name der Anwendung; so laufen bestehende Volumes weiter). Das PostgreSQL-Image übernimmt diese Werte beim erstmaligen Anlegen des Volumes; spätere Änderungen an den Umgebungsvariablen ändern keine bestehenden Zugangsdaten.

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

`up -d` startet die Initialisierung ebenfalls nach erfolgreicher Migration. Sie läuft im Web-Image (`leetnet-web:dev`); ihr Code ist [`cli.ts`](../src/server/installation/cli.ts), den `scripts/dev.sh` auch direkt mit Node ausführt. Beim ersten Einrichten übernimmt sie außerdem den LAN-Namen aus `LEETNET_PARTY_NAME` (1 bis 120 Zeichen), sonst gilt die Vorgabe der Datenbank.

Für Migration und Prüfung des aktuellen Schemas:

```sh
docker compose -f compose.yaml -f compose.build.yaml run --rm flyway migrate
docker compose -f compose.yaml -f compose.build.yaml run --rm flyway validate
```

| Konfiguration | Bedeutung |
| --- | --- |
| `LEETNET_DB_PASSWORD` | Erforderliches PostgreSQL-Passwort; bei bestehendem Volume muss es zum gespeicherten Passwort passen. |
| `LEETNET_ADMIN_PASSWORD`, `LEETNET_PARTY_NAME` | Startpasswort und LAN-Name für die erste Einrichtung; spätere Änderungen bleiben erhalten. |
| `LEETNET_DB_NAME`, `LEETNET_DB_USER` | Datenbank und Benutzer; jeweils `lantern`, wenn nicht gesetzt. |
| `LEETNET_WEB_PORT`, `LEETNET_WEB_BIND_ADDRESS` | Hostport `3000` und Bindung `0.0.0.0`, wenn nicht gesetzt. |
| `LEETNET_WEB_IMAGE`, `LEETNET_MIGRATE_IMAGE` | Image-Namen; aus dem Quellcode `leetnet-web:dev`, das Flyway-Image ersetzt `compose.build.yaml`. Releases nennen ihre Images fest. |
| `LEETNET_MIGRATIONS_DIR` | Verzeichnis der Flyway-SQL-Dateien; standardmäßig `db/migrations/`. |
| `LEETNET_DB_HOST`, `LEETNET_DB_PORT` | Für den lokalen Next.js-Prozess Datenbankhost und -port; standardmäßig `127.0.0.1:5432`. In Compose verwendet die Webapp `db:5432`. |
| `PORT` | Port des lokalen `npm run start`; standardmäßig `3000`. |

## Datenmodell und Login

| Migration | Umgesetzter Stand |
| --- | --- |
| `V001__konten_und_gruppen.sql` | Konten und Gruppen mit stabilen IDs, eindeutiger Nickname-Vergleich, eindeutige Konto-Gruppen-Mitgliedschaften sowie globale Aktionen und Gruppenfreigaben. |
| `V002__installation.sql` | Eine Installationszeile referenziert das erste Admin-Konto und die Standardgruppe. |
| `V003__sitzungen.sql` | Mehrere serverseitige Sitzungen pro Konto; beim Löschen eines Kontos werden dessen Sitzungen entfernt. |
| `V004__site_settings.sql` | Der LAN-Name mit Standardwert `LANtern` in der Installationszeile. |
| `V005__group_management.sql` | Die Aktionen `posts.publish` und `announcements.publish`, eindeutige Gruppennamen (ohne Groß-/Kleinschreibung) und eine Längenprüfung. |
| `V006__posts.sql` | Die Tabelle `posts` mit Autor (Fremdschlüssel auf das Konto), Titel, Text und Zeitstempeln samt Längenprüfungen. |
| `V007__post_navigation.sql` | Die Spalte `posts.navigation_added_at`: `NULL` bedeutet kein Menüeintrag, sonst bestimmt der Zeitpunkt die Reihenfolge im Menü. |
| `V008__announcements.sql` | `posts.is_announcement` (Standard `false`, bestehende Beiträge bleiben Beiträge) und `posts.withdrawn_at` für zurückgenommene Ankündigungen; Prüfungen: nur Ankündigungen sind zurücknehmbar, keine Ankündigung im Menü. |
| `V009__admin_group.sql` | Standardgruppe „Admin“ in `installation.admin_group_id` (eine vorhandene gleichnamige Gruppe wird übernommen); bisherige Admins und das eingebaute Admin-Konto werden Mitglieder, danach entfällt `accounts.is_admin`. Ein Fremdschlüssel auf die Mitgliedschaft hält das eingebaute Admin-Konto in der Gruppe. |
| `V010__account_skin.sql` | Spalte `accounts.skin` (`NULL` = keine eigene Wahl, Standard-Skin; Format per `CHECK`, gültige IDs prüft die Anwendung). |
| `V011__pages_and_announcements.sql` | Trennt `posts` in `pages` (mit `navigation_added_at`) und `announcements` (mit `withdrawn_at`); alle Zeilen behalten ihre ID. Beide Tabellen ziehen neue IDs aus derselben Sequenz `content_ids`, sodass eine ID höchstens eine Seite oder Ankündigung bezeichnet. Die Aktion `posts.publish` heißt `pages.publish`, alle Gruppenfreigaben bleiben erhalten. |
| `V012__page_hierarchy.sql` | `pages.parent_id` für genau eine Ebene Unterseiten (Fremdschlüssel und `CHECK` sichern die Ebene auch bei gleichzeitigen Änderungen; Löschen der übergeordneten Seite löst die Zuordnung) und `pages.position` für die Reihenfolge; die bisherige Menüreihenfolge bleibt. |
| `V013__announcement_comments.sql` | `announcement_comments` mit Ankündigung, Autor, Text (1 bis 1000 Zeichen) und Zeitpunkt. Das Löschen einer Ankündigung entfernt ihre Kommentare; ein Konto mit Kommentaren lässt sich nicht löschen. |
| `V015__chat_favorite_indexes.sql` | Indizes auf `chat_favorites.room_id` und `chat_favorites.conversation_id`, damit das Löschen eines Raums oder Gesprächs seine Favoriten ohne Tabellendurchlauf findet. |
| `V016__file_storage.sql` | Dateiablage: Kategorien (`file_categories`, Name ohne Groß-/Kleinschreibung eindeutig, Reihenfolge über `position`), Kategoriefreigaben je Gruppe mit der Stufe `download` oder `upload` (schließt Herunterladen ein; `file_category_grants`), vollständige Dateien (`files`: Kategorie, Anzeigename, zufällige Speicherkennung `storage_key`, Größe als `bigint` für Dateien über 20 GB, MIME-Typ, SHA-256, Uploader, Zeitpunkt) und offene Uploads (`upload_sessions`: Konto, Zielkategorie, Dateiname, Speicherkennung, Änderungszeit der gewählten Datei für das Fortsetzen nach dem Neuladen, angekündigte und empfangene Bytes, letzte Aktivität). Nur `files` bildet den Katalog; der Abschluss löscht die Upload-Sitzung und legt die Datei in einer Transaktion an. Eine Kategorie mit Dateien lässt sich nicht löschen; das Löschen einer leeren Kategorie, Gruppe oder eines Kontos nimmt Freigaben bzw. offene Uploads mit. |
| `V017__file_upload_id.sql` | `files.upload_id`: der Upload, aus dem eine Datei entstand (eindeutig, bei älteren Dateien `NULL`). Damit beantworten Standabfrage und erneuter Abschluss einen bereits abgeschlossenen Upload mit der Datei. |
| `V018__read_state.sql` | Lesestand für Benachrichtigungen und Ungelesen-Zähler. `accounts.read_baseline_at`: Alles bis dahin Erstellte gilt als gelesen. Bestehende Konten erhalten den Zeitpunkt des Upgrades, neue ihren Anlagezeitpunkt, beide also ohne Rückstand. `chat_read_states` hält je Konto und Raum bzw. 1:1-Gespräch die Position `(created_at, id)` der zuletzt gelesenen Nachricht. `announcement_reads` hält gelesene Ankündigungen je Konto; der Vermerk bleibt über Rücknahme und erneute Veröffentlichung. Benachrichtigungen werden nicht gespeichert, sondern bei der Abfrage aus Inhalten, Rechten und Lesestand abgeleitet. Der Lesestand bewegt sich nur vorwärts ([Anwendungsfall](../src/server/read-state.ts)). |
| `V019__notification_sound.sql` | `accounts.notification_sound`: ob das Konto zu neuen Benachrichtigungen einen Ton hört; für neue und beim Upgrade vorhandene Konten eingeschaltet. |
| `V020__read_access_since.sql` | `group_memberships.joined_at` und `chat_room_grants.granted_at`: seit wann ein Konto einen Raum lesen darf. Ein erst nachträglich lesbarer Raum zählt nur Nachrichten ab dann als ungelesen. Beim Upgrade erhalten Mitgliedschaften den Lesestand-Beginn ihres Kontos und Freigaben die Anlage ihres Raums, sodass sich kein Zähler ändert. Eine geänderte Freigabestufe behält den Zeitpunkt, Entzug und erneute Freigabe beginnen neu. |
| `V021__download_settings.sql` | `installation.download_bandwidth_mb`, `download_max_per_account` und `download_free_below_mb` mit den Standardwerten 80, 2 und 50 und ihren erlaubten Bereichen als `CHECK`. |
| `V022__account_seat.sql` | `accounts.seat`: optionale Platzbezeichnung (1 bis 20 Zeichen ohne umgebende Leerzeichen als `CHECK`), absichtlich nicht eindeutig. Vorhandene Konten beginnen ohne Platz. |
| `V023__group_color.sql` | `groups.color`: eine Farbe aus der festen Palette ([`group-colors.ts`](../src/domain/group-colors.ts)) als Name mit `CHECK`. Bestehende Gruppen starten mit `neutral`, die Admin-Gruppe mit `red`. |
| `V024__page_readers.sql` | `page_readers`: die Gruppen, auf die eine Seite beschränkt ist (Primärschlüssel aus Seite und Gruppe, beide mit `ON DELETE CASCADE`). Eine Seite ohne Zeile liest jedes angemeldete Konto; bestehende Seiten bleiben so offen. |
| `V025__announcement_audience.sql` | `announcement_audience`: die Empfängergruppen einer Ankündigung (Primärschlüssel aus Ankündigung und Gruppe, beide mit `ON DELETE CASCADE`). Eine Ankündigung ohne Zeile gilt für alle; bestehende bleiben so sichtbar. Vor dem Löschen der letzten Empfängergruppe nimmt die Anwendung die Ankündigung zurück und ordnet sie der Gruppe „Admin“ zu. |
| `V026__schedule.sql` | `schedule_items`: Programmpunkte mit Titel, Beginn, optionalem Ende (`CHECK`: nicht vor dem Beginn), Ort, Beschreibung, Autor und Zeitstempeln, indiziert nach Beginn; dazu die Aktion `schedule.manage` („Programm pflegen“). |
| `V027__tournaments.sql` | `tournaments`: Turniere mit Titel, Turniersystem (bisher nur K.-o.), Höchstzahl (2–64), Beginn, Anmeldeschluss (`CHECK`: nicht nach dem Beginn), Ort, Spielmodus, „Infos und Regeln“, Absagezeitpunkt und Ersteller, indiziert nach Beginn. `tournament_entries`: Teilnehmer je Turnier, bisher einzelne Konten; ein Konto je Turnier höchstens einmal, mit dem Turnier gelöscht. Dazu die Aktion `tournaments.manage` („Turniere leiten“). |
| `V028__tournament_teams.sql` | Teamturniere: `tournaments` bekommt Spieler je Team (2–10) und Ersatzspieler (0–3). `tournament_teams` (Name je Turnier eindeutig ohne Groß-/Kleinschreibung, offen oder nur mit Einladung, Kapitän ist Mitglied), `tournament_team_members` (ein Konto je Turnier in höchstens einem Team) und `tournament_team_invitations` (offene Einladungen mit Lesestand `read_at`). In `tournament_entries` belegt ein Team erst dann eine Stelle, wenn es vollständig ist. Alles wird mit dem Team bzw. Turnier gelöscht. |
| `V029__tournament_knockout.sql` | K.-o. spielen: `tournaments` bekommt Spiel um Platz 3, Startzeitpunkt und die Zahl der zuletzt ausgelosten Einträge; `tournament_entries` den Setzplatz. `tournament_matches` (Runde, Position, zwei Einträge desselben Turniers, Stand, wer ihn wann eingetragen hat; kein Unentschieden; Freilose sind keine Zeile; ein Eintrag mit Spiel lässt sich nicht löschen) und `tournament_round_times` (Startzeit je Rundenname). „Läuft“ und „Beendet“ werden aus Startzeitpunkt und offenen Spielen abgeleitet, nicht gespeichert. |
| `V030__tournament_match_reports.sql` | Gemeldete Ergebnisse: `tournament_match_reports`, höchstens eine je Spiel, mit meldender Seite, Stand, Revision, Widerspruch und Lesestand des Empfängers. Wer für eine Seite handelt, wird abgeleitet: das Konto des Eintrags bzw. der aktuelle Kapitän. Eine Meldung an einem entschiedenen Spiel wurde bestätigt; ein Eintrag der Turnierleitung löscht sie. Die Aktionen laufen über `POST /tournaments/<id>/actions` mit `intent=report` (`matchId`, `homeScore`, `awayScore`), `confirm` und `dispute` (`matchId`, `revision`, bei `dispute` optional `reason`). `intent=result` der Turnierleitung schickt die angezeigte `revision` mit, wenn eine Meldung zu sehen war; hat sie sich inzwischen geändert, wird nichts gespeichert. |
| `V031__tournament_corrections.sql` | Korrektur und Ausscheiden: `tournament_entries` bekommt, wer den Eintrag wann ausscheiden ließ; `tournament_matches` die Spalte `walkover` (`home`, `away` oder `none`). Ein entschiedenes Spiel hat einen Stand oder ist kampflos, nie beides. Der Baum wird nach jeder Änderung aus den gespielten Ständen und den Ausgeschiedenen neu abgeleitet (`settleKnockout`). Die Aktionen der Turnierleitung: `intent=correct` (`matchId`, `homeScore`, `awayScore`, `dependents`), `drop-out` (`entryId`) und `reinstate` (`entryId`, `dependents`). `dependents` sind die im Dialog genannten Spiel-IDs, durch Komma getrennt; sind inzwischen weitere betroffen, wird nichts geändert (409). |
| `V032__tournament_groups.sql` | Jeder gegen jeden und Gruppenphase: `tournaments` bekommt die Systeme `round_robin` und `groups`, Zahl der Gruppen (2, 4, 8), Weiterkommende je Gruppe (1, 2) und den Start der K.-o.-Phase; `tournament_entries` und `tournament_matches` die Spalte `group_number` (Spiele ohne sie gehören zum K.-o.-Baum; Jeder gegen jeden ist eine einzige Gruppe, `round` ist dort der Spieltag). Nur Gruppenspiele dürfen unentschieden enden; für Meldungen prüft das die Anwendung. Rundenzeiten kennen zusätzlich `matchday_2` bis `matchday_15`. Tabellen werden beim Lesen berechnet, nicht gespeichert; nach dem Start der K.-o.-Phase bestimmt `settleTournament` ihre erste Runde bei jeder Änderung neu aus den Tabellen. Neue Aktion der Turnierleitung: `intent=start-knockout`. Anlegen und Bearbeiten nehmen bei `format=groups` zusätzlich `groupCount` und `advancing`. |
| `V033__tournament_leaderboard.sql` | Rangliste: `tournaments` bekommt das System `leaderboard`, Wertung (`points` oder `time`), Höchstzahl der Versuche (1–10, leer = unbegrenzt) und den Zeitpunkt des Abschlusses; `max_participants` darf nur hier leer sein. `tournament_attempts`: Versuche je Eintrag mit Wert (Punkte bzw. Hundertstelsekunden), Melder und Zustand `open`, `accepted` oder `rejected`; mit dem Eintrag gelöscht. Gestartet ist eine Rangliste mit dem ersten Versuch, laufend ab ihrem Beginn, beendet mit dem Abschluss; Platzierungen werden beim Lesen berechnet. Aktionen über `POST /tournaments/<id>/actions`: `attempt` (`value`; Spieler bzw. Kapitän), für die Turnierleitung `enter-attempt` (`entryId`, `value`), `accept-attempt` und `reject-attempt` (`attemptId`), `close-leaderboard` und `reopen-leaderboard`. Anlegen und Bearbeiten nehmen bei `format=leaderboard` zusätzlich `scoring` und `attemptLimit`. |
| `V034__disabled_features.sql` | `installation.disabled_features`: Schlüssel der ausgeschalteten Funktionen, Standard leer (alles an). Ausschalten löscht keine Daten. |
| `V035__account_language.sql` | `accounts.language`: `de`, `en` oder leer (keine eigene Wahl; Cookie und Browsersprache entscheiden). |
| `V036__group_default_name.sql` | `groups.default_name` (Standard `false`): Kennzeichen, dass eine Systemgruppe ihren Namen in der Sprache des Betrachters zeigt. Gesetzt für die Admingruppe und für die Teilnehmergruppe, wenn sie noch „Teilnehmer“ heißt; erlischt beim Umbenennen. |
| `V037__file_name_order.sql` | Kollation `file_name_order` (ICU, ohne Groß-/Kleinschreibung, Zahlen nach Wert) für die Sortierung der Dateiliste nach Name und Uploader. |
| `V038__default_party_name.sql` | Spaltenvorgabe des LAN-Namens ist `Leetnet` für neue Installationen; ein gespeicherter Name bleibt. |

Mitgliedschaften und Freigaben referenzieren Konto-, Gruppen- und Aktionsschlüssel. Gruppenrechte addieren sich; die Installationsreferenzen bleiben bei Deaktivierung eines Kontos erhalten. Seiten und Ankündigungen bleiben auch bei deaktiviertem Autor erhalten; ein Konto mit eigenen Seiten, Ankündigungen, Kommentaren, Chatnachrichten, 1:1-Gesprächen oder hochgeladenen Dateien lässt sich nicht löschen.

Am Login verläuft der Aufruf vom [Formular](../src/ui/login-form.tsx) über den [HTTP-Einstieg](../src/app/login/route.ts) zur [Sitzungsverwaltung](../src/server/accounts/sessions.ts). [auth-http.ts](../src/app/auth-http.ts) liest die Sitzung für geschützte Seiten; die gemeinsame [Rechteprüfung](../src/domain/permissions.ts) wird unter anderem im [Admin-Einstieg](../src/app/admin/require-admin.ts) verwendet. Neue Einstiege nutzen [route-http.ts](../src/app/route-http.ts): `withSignedInAccount` prüft Herkunft und Sitzung und fängt Fehler ab; die Route meldet Ablehnungen mit `failure(status, Meldung)`. Aufrufe der Oberfläche erhalten JSON `{ error }`, ein ohne JavaScript abgeschicktes Formular wird mit `?error=<Code>` auf seine Seite zurückgeleitet. Beispiele für die Prüfung sind die [Login-HTTP-Tests](../tests/integration/login.test.ts), die [Admin-HTTP-Tests](../tests/integration/admin-dashboard.test.ts) und die [Rechte-Unit-Tests](../tests/unit/permissions.test.ts).

Eine Sitzung läuft 24 Stunden nach ihrer letzten Nutzung ab. Jede Seite oder Anfrage, der Verbindungsaufbau und jede Aktion im Chat zählen als Nutzung; die Verlängerung wird höchstens einmal pro Stunde gespeichert. Das Aktualisieren offener Verbindungen nach einer Rechteänderung zählt nicht. Das Cookie trägt nur das Token und hält 400 Tage, über den Ablauf entscheidet PostgreSQL.

Wer ohne Sitzung eine geschützte Seite aufruft, kommt nach der Anmeldung dorthin zurück. Der [Proxy](../src/proxy.ts) reicht dafür die angefragte Adresse an `requireAccount` weiter; als Ziel gelten nur Pfade der eigenen Anwendung ([Regel](../src/domain/return-path.ts)), sonst führt die Anmeldung nach „Mein Konto“.

### Missbrauchsschutz und Sicherheitsheader

- **Anmeldung**: Nach 5 Fehlversuchen innerhalb von 5 Minuten für ein Konto von einer Client-Adresse weist Leetnet weitere Versuche ab, auch mit dem richtigen Passwort, und bittet zu warten. Abgewiesene Versuche verlängern die Sperre nicht, eine erfolgreiche Anmeldung setzt die Zählung zurück. Andere Adressen und Konten sind nicht betroffen, damit niemand den Admin von einem fremden Gerät aus aussperrt. Passwörter über 128 Zeichen werden ohne Prüfung abgelehnt; das gilt auch für `LEETNET_ADMIN_PASSWORD`, das deshalb höchstens 128 Zeichen haben darf.
- **Chat**: Je Konto nimmt der Server höchstens 20 `chat:send` innerhalb von 10 Sekunden an, über alle Verbindungen und Gespräche. Weitere bestätigt er mit `rate-limited` und speichert nichts.
- **Header**: Jede Antwort trägt `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'` und `X-Content-Type-Options: nosniff`; `X-Powered-By` entfällt ([`next.config.mjs`](../next.config.mjs)).

Die [Grenzwerte](../src/domain/rate-limit.ts) gelten prozessweit: Die [Zähler](../src/server/rate-limiter.ts) liegen im Speicher des einen Webprozesses und beginnen nach einem Neustart leer. Die Client-Adresse ist die der TCP-Verbindung ([Server-Einstieg](../src/server/main.ts)), `X-Forwarded-For` wird nicht ausgewertet. Hinter einem vorgeschalteten Proxy teilen sich deshalb alle Clients eine Adresse.

### Abfragen je Anfrage

Die Grundabfragen jeder Seite sind drei: Sitzung ([`readSession`](../src/server/accounts/sessions.ts), mit Gruppen samt Beitrittszeit und dem Lesestand-Anfang des Kontos, die Verlängerung läuft in derselben Anweisung), die Installationszeile (LAN-Name und abgeschaltete Bereiche in einer Abfrage, [`installation.ts`](../src/server/installation.ts); ist nur eine der beiden Spalten unlesbar, liest ein Rückfall sie einzeln, damit ein fehlender Name die Bereiche nicht schließt) und die Navigation. Eine Seite liest die Installationszeile über React `cache()` einmal; ein Route-Handler über `withSignedInAccount`, das die Anfrage in einen [Anfragebereich](../src/server/request-scope.ts) (AsyncLocalStorage) stellt. Außerhalb davon (Socket.IO, Hintergrundarbeit) liest jeder Aufruf neu. Die Budgets je Seite und Einstieg und ihre Messung stehen in [performance.md](performance.md).

## Sicherung und Wiederherstellung

Eine Installation aus einem Release sichert, stellt wieder her und aktualisiert sich mit `leetnet backup`, `restore` und `update` ([Anleitung](installation.md#back-up)). Die folgenden Schritte von Hand gelten für einen aus dem Quellcode gestarteten Stack (`-f compose.yaml -f compose.build.yaml` an jeden Befehl anhängen). Vor einem Update die Webapp stoppen, damit nach dem Sicherungszeitpunkt keine weiteren Änderungen eingehen. PostgreSQL bleibt dabei für `pg_dump` erreichbar. Das Archiv enthält unter anderem Passwort-Hashes und Sitzungen und gehört an einen geschützten Ort. Es sichert eine Datenbank, keine Dateien, Compose-Konfiguration, Images oder globalen PostgreSQL-Rollen; die Dateien sichert der Befehl unter [Dateien sichern](#dateien-sichern), das übrige muss separat bereitstehen. Die folgenden Befehle gelten für die oben eingerichtete Compose-Installation:

```sh
docker compose stop web
umask 077
backup_datei="leetnet-$(date +%Y%m%d-%H%M%S).dump"
( set -o noclobber; docker compose exec -T db sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-acl' > "$backup_datei" ) && test -s "$backup_datei"
```

Nur nach erfolgreicher Sicherung fortfahren. Zum Prüfen oder Wiederherstellen zunächst eine **neue, leere** Datenbank anlegen; `createdb` bricht ab, wenn der Name schon existiert. Die laufende Datenbank wird dadurch nicht überschrieben. Für die Validierung müssen die zur Sicherung passenden Migrationsdateien vorhanden sein.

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

Bei einem Bind-Mount lässt sich das Verzeichnis auch mit den Mitteln des NAS sichern. Passen Datenbank und Dateien nicht zum selben Zeitpunkt, gilt: Teildateien ohne Upload-Sitzung und Inhalte ohne Datei-Eintrag erscheinen nicht im Katalog. Teildateien gibt der Server beim nächsten Start frei; Inhalte ohne Datei-Eintrag bleiben liegen und lassen sich nach einem Abgleich von Hand löschen. Ein Eintrag ohne Inhalt antwortet beim Download mit 404 (Meldung im Serverlog). Eine Upload-Sitzung, deren Teildatei fehlt oder kürzer ist als vermerkt, wird beim Fortsetzen verworfen.

`bash scripts/test-backup-restore.sh` führt diese Sicherung und Wiederherstellung mit Testkonten und Gruppen in einem eigenen Compose-Projekt aus. Der Test prüft auch Fremdschlüssel, den LAN-Namen, Flyway und die Anmeldung nach dem Wiederanlauf und entfernt anschließend seine Testdaten.

Die [Abnahme der Dateiablage](../tests/system/files-acceptance.test.ts) läuft im selben Offline-Stack: Bild und ein 320-MB-Archiv hochladen, den Upload durch einen Neustart mitten im Abschnitt unterbrechen und fortsetzen, Abbruch und Rechteentzug prüfen. Sie sichert Datenbank und Speicherverzeichnis mit den Befehlen oben, löscht beide Volumes, stellt sie wieder her und vergleicht die Prüfsummen der heruntergeladenen Dateien.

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

## Tests und Harness

Nach `npm ci` lässt sich der Harness im Projektverzeichnis ausführen.

```sh
npm run check:harness
```

Der Harness läuft nach der Installation lokal. Er prüft den Code mit ESLint und testet seine Regeln an kleinen, temporären TypeScript-Projekten. Dabei müssen gültige Modulimporte bestehen und ein Serverimport aus der UI, ein Importzyklus, ein Typfehler und ein bedingt aufgerufener React-Hook auffallen.

`npm run check:deadcode` ([Prüfung](../scripts/check-deadcode.mjs), Konfiguration in [`knip.json`](../knip.json), Teil von `check:harness`) meldet mit knip ungenutzte Dateien, Exporte, Typen und Abhängigkeiten und selbst ungenutzte CSS-Klassen, Design-Tokens, Textschlüssel und Skripte. Ein Name gilt als benutzt, wenn er irgendwo im Code vorkommt, auch als fester Teil einer zusammengesetzten Klasse (`button-${variant}`); Textschlüssel zählen als benutzt bei `.schluessel` oder als Zeichenkette. `--breakpoint-*`-Tokens sind ausgenommen (sie stehen dokumentarisch in Medienabfragen). Neue Einstiegspunkte (Skripte, Testläufer) trägt man unter `entry` in `knip.json` ein; Werkzeuge, die nur über `node --import` geladen werden (`tsx`), unter `ignoreDependencies`.

Die Pixelschrift `public/fonts/ArialPixel-Leetnet.ttf` des Skins „CS 1.6“ entsteht aus der Originalschrift mit `python3 scripts/build-cs16-font.py` (braucht `fontTools`); die Datei im Repository wird nur nach einer Änderung am Skript neu erzeugt.

| Entwicklungsstand | Befehl | Was er prüft |
| --- | --- | --- |
| Jetzt, auch ohne App | `npm run check:harness` | Linting, Stylesheet-Regel (`npm run check:styles`), Regel gegen toten Code (`npm run check:deadcode`) und ausführbare Selbsttests der Konfiguration |
| Ab dem ersten Anwendungscode in `0.1-01` | `npm run typecheck` und `npm run check:architecture` | Strikte TypeScript-Prüfung und Abhängigkeiten unter `src/` |
| Unit-Tests | `npm run test:unit` | Komponententests und später fachliche Unit-Tests |
| Integrationstests | `npm run test:integration` | Erstinstallation, Rechte und HTTP-Einstiege mit isolierten PostgreSQL-Testdatenbanken |
| Browsertest | `npm run test:browser` | Bedienung per Tastatur, Layout und Skins im Browser prüfen |
| Systemtests | `npm run test:system` | Compose-Start, Offline-Betrieb, Installation aus dem Release-Archiv auf einem frischen Rechner ohne Internet, Sicherung/Wiederherstellung, Abnahmen der Dateiablage und der Benachrichtigungen und `scripts/test-migrations.sh` |
| Messung der Leistung | `npm run perf` | Seed einer großen Datenbank, Serverzeit und Abfragen je Seite und Einstieg, Pläne der teuersten Abfragen, JavaScript/CSS und Web Vitals je Route (Chromium), Chatzustellung bei 60 Socket.IO-Clients, Speicher des Node-Prozesses; Bericht unter `.cache/perf/`, Verfahren, Budgets und die Optimierungen von 0.8-10 in [`docs/performance.md`](performance.md); der Datenbank-Pool (`max` 10) liegt auf `globalThis`, `next.config.mjs` setzt für `/fonts/*` 30 Tage Cache |
| Leistungsbudget | `npm run check:perf` | Wie `npm run perf` (Docker Compose und Chromium), scheitert bei überschrittenem Budget aus [`tests/perf/budgets.ts`](../tests/perf/budgets.ts): Abfragezahlen, Assets, sequenzielle Scans und Chatverluste sofort, Zeiten und Speicher erst in 2 von 3 Messungen |
| Messung unter Last | `npm run perf:load` | 60 gleichzeitige Clients je Einstieg: Durchsatz, p95 und Wartezeit im Datenbank-Pool; Bericht unter `.cache/perf/load.md`, Verfahren in [`docs/performance.md`](performance.md) |
| Prüfung ohne Datenbank | `npm run check` | Harness, Typen, Architektur und Unit-Tests |
| Vollständige Prüfung | `npm run check:full` | Zusätzlich Integrations-, Browser- und Systemtests, `check:perf` und Build |

Die Produkttests verwenden den Node-Testläufer mit `tsx` für TypeScript und TSX. Testdateien mit der Endung `.test.ts`, `.test.tsx`, `.test.js`, `.test.mjs` oder `.test.cjs` liegen unter `tests/unit/`, `tests/integration/`, `tests/browser/` beziehungsweise `tests/system/`. Ein leerer Testbereich oder ein fehlgeschlagener Test beendet den jeweiligen Befehl mit einem Fehler. Integrations-, Browser- und Systemtests sowie `check:full` benötigen Docker Compose mit Zugriff auf den Docker-Dienst. Browser- und Systemtests starten Chromium über `launchChromium` (`tests/fixtures/browser.ts`), das alle Seiten auf `de-DE` setzt; Englisch fordert ein Test mit `locale: 'en-US'` an. Für Browser- und Systemtests einmalig `npx playwright install chromium` ausführen. Alternativ kann `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` auf ein vorhandenes Chromium- oder Chrome-Programm zeigen. Die LAN-Abnahmen sind als eigene Schritte im Arbeitsplan aufgeführt.

`npm run test:system` ist nötig bei Änderungen an `compose*.yaml`, `Dockerfile*`, `db/migrations/` oder den Startskripten (`scripts/start.sh`, `scripts/dev.sh`) und vor jeder LAN-Abnahme.

### Einzelne Dateien und Laufumgebung

```sh
npm run test:integration -- tests/integration/login.test.ts
```

```sh
npm run test:browser -- tests/browser/skins.test.ts
```

Integrations- und Browsertests starten über den [Testrunner](../scripts/run-tests.mjs); ein direkter Aufruf mit `node --test` hat keine Testumgebung. Je Lauf entstehen ein PostgreSQL-Container mit einer migrierten und initialisierten Vorlagendatenbank, aus der jeder Test eine eigene Kopie erhält, und ein Produktions-Build, den jeder Test mit dem [Servereinstieg](../src/server/main.ts) gegen seine Datenbank startet ([Laufumgebung](../scripts/test-environment.mjs)). Der Build liegt unter `.cache/leetnet-test-build/` und wird wiederverwendet, solange sich `src/`, `public/`, `tests/fixtures/app/`, `scripts/build-server.mjs`, Abhängigkeiten und Konfiguration nicht ändern. Seiten, die nur Tests brauchen, liegen unter `tests/fixtures/app/` und gelangen weder in `npm run build` noch ins Docker-Image. Entwicklungsserver und `.next/` bleiben unberührt. Nach einem Abbruch räumt der Lauf seine Container und Datenbanken auf; wurde er hart beendet (`kill -9`), erledigt das der nächste Lauf.

Testdateien laufen parallel: standardmäßig halb so viele wie Prozessorkerne, höchstens 6 (Systemtests höchstens 2). `LEETNET_TEST_CONCURRENCY` setzt einen anderen Wert.

### Screenshot-Vergleich der Galerie

`tests/browser/component-gallery.test.ts` vergleicht die Galerie je Skin mit den Referenzbildern unter `tests/browser/screenshots/` (höchstens 0,1 % abweichende Pixel) und prüft den Textkontrast. Weicht ein Bild ab, liegt die aktuelle Aufnahme unter `.cache/screenshot-failures/`. Nach einer gewollten Änderung werden die Referenzen neu geschrieben und vor dem Einchecken angesehen:

```sh
LEETNET_UPDATE_SCREENSHOTS=1 npm run test:browser -- tests/browser/component-gallery.test.ts
```

Die Bilder hängen von Schriftdarstellung und Chromium-Version ab; auf einem anderen Rechner können neue Referenzen nötig sein.

### Screenshots für das UI-Review

`npm run ui:screenshots` startet die App wie ein Browsertest mit Beispieldaten und nimmt die genannten Ansichten in jedem Skin bei 1280 und 390 px auf. Bilder und eine Liste (`index.md`, mit HTTP-Status und horizontalem Überlauf) liegen danach unter `.cache/ui-review/`; jeder Lauf ersetzt den vorigen. Rollen (`participant:`, `visitor:`, sonst Admin), Klicks (`>>Knopfname`) und die Beispieldaten beschreibt [`tests/ui-review/capture.ts`](../tests/ui-review/capture.ts). Es braucht wie die Browsertests Docker Compose und Chromium.

```sh
npm run ui:screenshots -- /admin/participants participant:/chat/rooms/1 '/admin/chat-rooms>>Raum anlegen'
```

Der Claude-Code-Agent [`ui-review`](../.claude/agents/ui-review.md) vergleicht diese Bilder mit [`docs/design-system.md`](design-system.md); `/schritt` setzt ihn bei jedem Schritt mit Oberfläche ein.

### Screenshots für die Dokumentation

`npm run docs:screenshots` erzeugt die Bilder für README, Dokumentation und Landingpage unter `docs/screenshots/de/` und `en/`. Es startet den Produktions-Build wie ein Browsertest mit der erfundenen Party „ColdOak LAN“ (je Sprache in dieser Sprache) und nimmt jede Ansicht bei 1440 px im Standard-Skin auf; `<ansicht>-<skin>.webp` und `<ansicht>-mobile.webp` (390 px) gibt es für eine Auswahl. Server und Browser stehen auf einer festen Uhrzeit, deshalb ersetzt ein erneuter Lauf ohne Änderung an der Oberfläche die Dateien Byte für Byte (auf demselben Rechner mit derselben Chromium-Version). Daten und Ansichten beschreiben [`tests/docs-screenshots/demo-data.ts`](../tests/docs-screenshots/demo-data.ts) und [`capture.ts`](../tests/docs-screenshots/capture.ts). Die Demo-Zeit liegt im Juni 2030; sie muss vor der echten Uhr liegen, weil die Datenbank ihre eigene Zeit behält. Es braucht wie die Browsertests Docker Compose und Chromium.

### Laufzeiten

Gemessen am 03.12.2026 auf einem Rechner mit 12 Kernen und vorhandenen Docker-Images:

| Suite | Vorher | Nachher, neuer Build | Nachher, Build aus dem Cache |
| --- | --- | --- | --- |
| `test:integration` | 136 s | 58 s | 52–55 s |
| `test:browser` | 176 s (ein Test lief in eine Zeitüberschreitung) | 36 s | 29 s |
| `test:system` | in den beiden Suiten oben enthalten | 102 s | – |

