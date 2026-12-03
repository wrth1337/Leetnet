# LANtern

LANtern ist eine lokal betriebene Webapp für LAN-Partys. Features, Versionen und Abnahmen stehen im [Produktplan](LANtern-Produktplan.md). Die Implementierung folgt dem [Arbeitsplan](LANtern-Arbeitsplan.md). Die [Entwicklungsregeln](AGENTS.md) beschreiben die Zuständigkeiten von Frontend, Fachlogik und Backend. Claude Code liest sie über [CLAUDE.md](CLAUDE.md); ein Arbeitsplan-Schritt wird dort mit `/schritt <ID>` beauftragt.

## Lokal entwickeln

Du benötigst Node.js 24, npm, Bash und Docker Compose ab 2.33.1. Starte im Projektverzeichnis.

```sh
npm ci
npm run dev
```

`npm run dev` startet PostgreSQL im separaten Compose-Projekt `lantern-dev`, führt Flyway aus und richtet beim ersten Start das Admin-Konto ein. Öffne `http://127.0.0.1:3000` und melde dich mit dem Nickname **Admin** und dem Passwort **Admin** an. Der Entwicklungsserver und die Datenbank sind über die Loopback-Adresse erreichbar. Next.js und Socket.IO laufen in einem Prozess ([Live-Verbindungen](#live-verbindungen-socketio)): Seiten und Komponenten laden heiß nach, Änderungen am Servereinstieg und an `src/server/realtime/` gelten erst nach einem Neustart von `npm run dev`.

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
`npm run build` erzeugt den Next.js-Build unter `.next/` und den gebündelten Servereinstieg `build/server.mjs`; `npm run start` startet diesen Server. Er braucht daneben `node_modules/`, `public/` und `next.config.mjs`, so liegt er auch im Docker-Image. Mit `PORT` oder `npm run start -- --port 3001` lässt sich der Port ändern; `--hostname 127.0.0.1` beschränkt den lokalen Server auf Loopback.

`src/app/` enthält die Next.js-Einstiege, `src/ui/` die Darstellung und `src/server/` die Anmeldung, die Sitzungsverwaltung und den Datenbankzugriff.

Die geschützte Seite `/account` („Mein Konto“) zeigt oben eine Profilkarte mit Initialen-Avatar, Nickname, Namen, Konto-ID (mit Kopierknopf) und Gruppen als Chips; Admins sehen zusätzlich ein Admin-Kennzeichen und einen Link zur Verwaltung. Darunter stehen die Karten „Profil“, „Darstellung“, „Sicherheit“ und „Sitzung“ (auf breiten Bildschirmen zweispaltig); Rückmeldungen erscheinen in der jeweiligen Karte. Sitzungen laufen 24 Stunden nach ihrer letzten Nutzung ab (siehe „Datenmodell und Login“). Beim Abmelden widerruft LANtern die aktuelle Sitzung in PostgreSQL. In der Karte „Profil“ ändern Teilnehmer ihren Nickname (1 bis 32 Zeichen; ein belegter Name wird mit Hinweis abgewiesen und der bisherige Login gilt weiter) und in der Karte „Sicherheit“ ihr Passwort (8 bis 128 Zeichen, das aktuelle Passwort ist nötig; andere Sitzungen enden, die aktuelle bleibt). Ein neuer Nickname gilt ab der nächsten Anmeldung; Konto-ID, Gruppen und Sitzungen bleiben unverändert ([Nickname](src/app/account/nickname/route.ts), [Passwort](src/app/account/password/route.ts), [Anwendungsfall](src/server/accounts/settings.ts)). Das gemeinsame Seitengerüst und die Formularbausteine verwenden die Basis-Stylesheets unter `src/ui/skins/base/` (Layout und Struktur, nur Design-Tokens, keine Farbwerte; nach Feature aufgeteilt in `shell.css`, `forms.css`, `content.css`, `admin.css` und `chat.css`, die [`layout.tsx`](src/app/layout.tsx) in dieser Reihenfolge lädt, weil die Kaskade davon abhängt) und den Skin des Kontos (`src/ui/skins/<id>.css`, registriert in `src/domain/skins.ts`). Jedes Konto wählt seinen Skin in der Karte „Darstellung“ (kleine Vorschau je Skin, die Wahl wirkt und wird sofort gespeichert; die Vorschau nutzt die Tokens des Skins über `data-skin` am Vorschau-Element, daher gelten Skin-Selektoren als `[data-skin='<id>']`); die Wahl liegt in `accounts.skin` ([Route](src/app/account/skin/route.ts)), der Server setzt `data-skin` am `<html>`-Element. Ohne Wahl und für Abgemeldete gilt der Standard-Skin `catppuccin-mocha` (modern, abgerundet, Schrift Inter); `cs16` bleibt in „Mein Konto“ wählbar. Ein neuer Skin ist eine CSS-Datei mit allen Tokens aus dem Kopfkommentar der `base/shell.css` plus ein Eintrag in der Registry. Die Schriften liegen mit ihren Lizenzen unter `public/fonts/` und werden lokal ausgeliefert. Die Farben des Skins „Catppuccin Mocha“ stammen aus der [Catppuccin-Mocha-Palette](https://catppuccin.com/palette/) (MIT-Lizenz, Copyright © Catppuccin); die Schrift Inter steht unter der SIL Open Font License 1.1. Alle Icons stammen aus dem zentralen Modul `src/ui/icons.tsx` und sind Formen aus [Lucide](https://lucide.dev) (ISC-Lizenz, Text unter `public/third-party/lucide-LICENSE.txt`); Größe und Strichstärke kommen aus den Skin-Tokens `--icon-size` und `--icon-stroke`. Icon-Knöpfe (`IconButton`, `IconLink` in `src/ui/components/form.tsx`) behalten ihren zugänglichen Namen und zeigen denselben Text als Tooltip bei Hover und Tastaturfokus.

Die Kopfzeile bleibt beim Scrollen sichtbar: links Marke und LAN-Name, in der Mitte die Hauptnavigation, rechts das Benutzermenü ([Seitengerüst](src/ui/components/site-shell.tsx)) mit „Mein Konto“, für Admins „Verwaltung“, und „Abmelden“. Unter 800 px liegt die Hauptnavigation hinter dem Knopf „Menü“; abgemeldet hätte er nur „Startseite“ zu bieten, deshalb entfällt er dort samt Navigation, und der LAN-Name darf zwei Zeilen belegen. Aufklappmenüs verwenden den gemeinsamen Baustein [`disclosure-menu.tsx`](src/ui/components/disclosure-menu.tsx) (Pfeiltasten, Escape, Klick außerhalb); Navigationseinträge mit `children` werden so dargestellt. Die Verwaltung hat eine vertikale Seitennavigation mit Icons ([Layout](src/ui/admin/admin-layout.tsx)) und je Ansicht eine eigene Adresse: `/admin/settings` (Einstellungen, LAN-Name), `/admin/participants`, `/admin/permissions` (Rechte), `/admin/chat-rooms` (Chaträume), `/admin/pages` (Seiten) und `/admin/announcements`; `/admin` leitet auf die Einstellungen. Jede Seite prüft die Admin-Mitgliedschaft selbst ([`requireAdmin`](src/app/admin/require-admin.ts)), die schreibenden Einstiege liegen unter `/admin/api/…`. Admin ist, wer zur Standardgruppe „Admin“ gehört; Admins haben alle globalen Rechte, auch die künftiger Features. Die Verwaltung prüft diese Mitgliedschaft bei jedem Aufruf, ein Entzug wirkt also in derselben Sitzung ([Regel](src/domain/permissions.ts)). Für globale Gruppenaktionen genügt eine passende Freigabe in einer der aktuellen Gruppen. Unter „Teilnehmer“ zeigt eine Tabelle Name, Nickname, Gruppen und Status aller Konten (auch Admins) mit Suche nach Name und Nickname sowie Statusfilter. Jede Zeile bündelt ihre Aktionen im Menü „Aktionen“; unter 800 px werden die Zeilen dieser und der übrigen Verwaltungstabellen zu Karten mit beschrifteten Werten ([Stylesheet](src/ui/skins/base/admin.css)). Alle Aktionen laufen in Dialogen ([Dialog-Baustein](src/ui/components/dialog.tsx), [Dialoge](src/ui/admin/participant-dialogs.tsx)), das Ergebnis erscheint im selben Dialog: „Teilnehmer anlegen“ (Vor- und Nachname; LANtern vergibt Nickname und Standardpasswort, ordnet das Konto „Teilnehmer“ zu und zeigt die Zugangsdaten einmalig mit Kopierknopf), Namen bearbeiten, Passwort neu setzen (erzeugtes Passwort, einmalig angezeigt, beendet bestehende Sitzungen), Deaktivieren und Reaktivieren sowie Löschen, jeweils mit Bestätigung. Gelöscht werden nur Konten ohne eigene Inhalte (heute Seiten, Ankündigungen, Kommentare, Chatnachrichten und 1:1-Gespräche); Mitgliedschaften und Sitzungen entfallen in einer Transaktion, und ein Fremdschlüssel verhindert das Löschen auch bei gleichzeitigem Veröffentlichen. Sonst bietet der Dialog „Stattdessen deaktivieren“ an; deaktivierte Konten verlieren bestehende Sitzungen sofort. Das eingebaute Admin-Konto und das eigene Konto lassen sich weder deaktivieren noch löschen ([Einstieg](src/app/admin/api/participants/[id]/route.ts), [Anwendungsfall](src/server/participants.ts), [Suche](src/domain/participant-search.ts)). Unter „Rechte“ trennen zwei Reiter mit eigenen Adressen die Ansichten: „Übersicht“ (`/admin/permissions`, [Ansicht](src/ui/admin/permissions-matrix.tsx)) zeigt eine Matrix Gruppen × globale Rechte mit Schaltern; sie ist die einzige Stelle, an der globale Rechte geändert werden, und jedes Recht in der [Aktionsliste](src/domain/group-actions.ts) hat eine kurze Beschreibung. Darunter listet „Raumfreigaben“ ([Ansicht](src/ui/admin/resource-grants.tsx)) nur lesend je Gruppe die freigegebenen Chaträume mit „Lesen“ oder „Schreiben“ und verlinkt zur Raumverwaltung, wo diese Freigaben geändert werden; „Allgemein“ braucht keine, und „Admin“ zeigt „Alle Rechte“. Kategorie-Freigaben der Dateiablage kommen in v0.3 als weitere Spalte hinzu. „Gruppen“ (`/admin/permissions/groups`, [Ansicht](src/ui/admin/groups-view.tsx)) hat eine feste Höhe: links die Gruppenliste (Mitgliederzahl, Kennzeichen „Standardgruppe“), rechts die gewählte Gruppe mit der Mitgliederliste (entfernen), „Umbenennen“ und „Löschen“; „Mitglieder hinzufügen“ öffnet den Dialog „Mitglieder verwalten“ ([Dialog](src/ui/admin/members-dialog.tsx)) mit einer such- und sortierbaren Tabelle aller Konten ([Sortierung](src/domain/participant-sort.ts)), in der man Mitglieder hinzufügt und entfernt; Gruppenliste und Mitgliederliste scrollen jeweils in ihrem Bereich, sodass der Wechsel zwischen Gruppen weder Seitenhöhe noch Scrollposition ändert. Die gewählte Gruppe steht als `?group=<id>` in der Adresse und bleibt nach dem Neuladen erhalten; in der schmalen Ansicht öffnet sie als eigene Ansicht mit „Zurück“. „Gruppe anlegen“, Umbenennen und Löschen laufen in Dialogen ([Dialoge](src/ui/admin/group-dialogs.tsx)); Namen sind ohne Beachtung der Groß-/Kleinschreibung eindeutig. Das Löschen einer eigenen Gruppe nennt im Bestätigungsdialog die Mitgliederzahl und entfernt Mitgliedschaften und Freigaben in einer Transaktion; die Konten bleiben, verlieren aber Rechte, die nur diese Gruppe gewährt hat. Die Regeln stehen in [`group-protection.ts`](src/domain/group-protection.ts): Standardgruppen sind nicht löschbar, aus „Teilnehmer“ lässt sich niemand entfernen, „Admin“ ist nicht umbenennbar und zeigt „Alle Rechte“ statt Schaltern, und das eingebaute Admin-Konto bleibt immer ihr Mitglied. Unter „Seiten“ ([Ansicht](src/ui/admin/pages-view.tsx)) listet eine Tabelle alle Seiten mit Titel, Autor, letzter Änderung und Navigationsstatus. Admins nehmen eine Seite in die Navigation auf oder entfernen den Menüeintrag und löschen Seiten nach Bestätigung (der Menüeintrag entfällt mit; [Einstieg](src/app/admin/api/pages/[id]/route.ts)). Eine Seite kann Unterseite einer anderen sein, es gibt genau eine Ebene ([Regel](src/domain/page-hierarchy.ts), in PostgreSQL abgesichert). Die übergeordnete Seite wählen nur Admins im Editor der Verwaltung; eine Seite mit eigenem Menüeintrag verliert ihn dabei. Nur übergeordnete Seiten kommen in die Navigation, ihre Unterseiten erscheinen im Aufklappmenü hinter der Seite selbst und zeigen einen Brotkrumenpfad. Die Liste rückt Unterseiten ein; Menüeinträge und Unterseiten sortieren Admins mit „Nach oben“ und „Nach unten“. Beim Löschen einer übergeordneten Seite nennt die Bestätigung ihre Unterseiten, die eigenständig werden. Die Adresse `/pages/<id>` bleibt bis zum Löschen gültig. Der [Editor](src/ui/content-editor.tsx) öffnet als eigene Seite in der Verwaltung (`/admin/pages/new`, `/admin/pages/<id>/edit`) mit Titel, Formatierungsleiste, Vorschau-Umschalter und Warnung bei ungespeicherten Änderungen; Admins bearbeiten jede Seite, Mitglieder mit dem Recht „Seiten veröffentlichen“ (`pages.publish`) nur eigene über `/pages/new` und `/pages/<id>/edit` ([Regel](src/domain/pages.ts)). Außerhalb der Verwaltung ist er so breit wie in ihr. Nach dem ersten Speichern wechselt er, ohne neu zu laden, auf die Bearbeiten-Adresse des Beitrags. Alle angezeigten Zeiten formatiert [`time-format.ts`](src/domain/time-format.ts) je Zweck in der Zeitzone `Europe/Berlin`. Der Text ist eine Markdown-Teilmenge (Überschriften, Listen, Links, fett/kursiv, Code), die ein eigener Parser ([`markdown.ts`](src/domain/markdown.ts)) in einen Baum übersetzt und React ohne rohes HTML ausgibt ([Darstellung](src/ui/markdown.tsx)); eingegebenes HTML und Links mit Schemata außer `http(s)`, `mailto` und Pfaden bleiben Text. Nackte `http(s)`-Adressen werden zu Links, nach derselben Regel wie in Chatnachrichten und Kommentaren ([`links.ts`](src/domain/links.ts)); Satzzeichen, Anführungszeichen und eine nicht geöffnete Klammer am Ende gehören nicht dazu. Detailseite und Editor-Vorschau nutzen dieselbe Darstellung. Die Startseite zeigt je Beitrag einen Klartext-Auszug ohne Formatierung und Links: Er wird aus dem geparsten Markdown gebildet und bei mehr als 200 Zeichen zwischen zwei Wörtern mit „…“ gekürzt ([`excerpt.ts`](src/domain/excerpt.ts)). Zeichengrenzen zählen überall wie PostgreSQL nach Zeichen (ein Emoji ist eines, ein Zeilenumbruch auch; [`text.ts`](src/domain/text.ts)), IDs prüft eine gemeinsame Regel ([`entity-id.ts`](src/domain/entity-id.ts)). Unter „Ankündigungen“ ([Ansicht](src/ui/admin/announcements-view.tsx)) stehen aktive und zurückgenommene Ankündigungen getrennt; Admins legen sie im selben Editor an und bearbeiten sie (`/admin/announcements/new`, `/admin/announcements/<id>/edit`), nehmen sie zurück, veröffentlichen sie erneut und löschen sie nach Bestätigung ([Einstieg](src/app/admin/api/announcements/[id]/route.ts)). Mitglieder mit dem Ankündigungsrecht (etwa die Küche) nutzen weiter `/announcements/new`, `/announcements/<id>/edit` und die Detailseite `/announcements/<id>` ([Regel](src/domain/announcements.ts)); Löschen bleibt Admins vorbehalten. Die Detailseite zeigt Titel, Status („Aktiv“ oder „Zurückgenommen“), Autor und Veröffentlichungszeit; Berechtigte haben dort eine Werkzeugleiste mit „Bearbeiten“ und „Von der Startseite nehmen“ bzw. „Wieder veröffentlichen“. Unter der Detailseite kommentiert jedes angemeldete Konto aktive Ankündigungen (Text mit 1 bis 1000 Zeichen, `http(s)`-Adressen werden zu Links). Eigene Kommentare kann man nach Bestätigung löschen, Admins und Mitglieder mit dem Ankündigungsrecht jeden; zurückgenommene Ankündigungen zeigen ihre Kommentare weiter, nehmen aber keine neuen an ([Regeln](src/domain/comments.ts), [Anwendungsfall](src/server/comments.ts), [Einstieg](src/app/announcements/[id]/comments/route.ts), [Ansicht](src/ui/comments/comment-section.tsx)). Die Startseite zeigt je Ankündigung die Kommentarzahl. Angemeldete Konten sehen auf der Startseite aktive Ankündigungen, die Vorschau der neuesten Seiten und die Detailansicht unter `/pages/<id>`. Die Startseite führt auch zu den übrigen Einstiegen ([Startseite](src/ui/home-page.tsx)): „Alle Seiten“ (`/pages/all`, [Ansicht](src/ui/page-list.tsx)) listet für jedes angemeldete Konto sämtliche Seiten nach Titel und kennzeichnet eigene; mit `pages.publish` steht daneben „Seite verfassen“, mit dem Ankündigungsrecht „Ankündigung verfassen“ und „Zurückgenommene Ankündigungen“ (`/announcements/withdrawn`, [Ansicht](src/ui/withdrawn-announcements.tsx); ohne das Recht 403), von dort lässt sich eine Ankündigung öffnen und wieder veröffentlichen. Gespeichert wird über `/pages` und `/pages/<id>/update` bzw. `/announcements` und `/announcements/<id>/update` ([gemeinsamer Ablauf](src/app/content-http.ts)). Frühere Adressen `/posts/<id>` leiten nach der Anmeldung dauerhaft (308) auf `/pages/<id>` bzw. `/announcements/<id>` weiter ([Weiterleitung](src/app/posts/[id]/page.tsx)). Änderungen gelten bei der nächsten Anfrage, weil die Sitzung Gruppen und Freigaben live liest ([Einstiege](src/app/admin/api/groups/route.ts), [Anwendungsfall](src/server/group-management.ts), [Aktionsliste](src/domain/group-actions.ts)).

In der Verwaltung können Admins den Namen der LAN-Party ändern. Neue Installationen und bestehende Datenbanken heißen zunächst `LANtern`; der gespeicherte Name erscheint für alle Besucher im Seitenkopf, auf der Startseite und im Browsertitel. Der Footer lautet `Powered by LANtern`. Jede Seite setzt davor ihren eigenen Browsertitel, etwa `Mein Konto – Northcon`; die Startseite zeigt den Namen allein. Unbekannte Adressen (404), fehlender Zugriff (403) und Serverfehler haben eigene Seiten mit Rückweg zur Startseite. Für den 403-Status ist in `next.config.mjs` die experimentelle Next.js-Option `authInterrupts` aktiviert.

## Live-Verbindungen (Socket.IO)

Ein Node-Prozess bedient HTTP und Socket.IO am selben Port. Der [Servereinstieg](src/server/main.ts) startet Next.js und hängt Socket.IO unter `/socket.io` an denselben HTTP-Server. Entwicklung, Testläufe, `npm run start` und Compose verwenden diesen Einstieg, den [esbuild](scripts/build-server.mjs) nach `build/server.mjs` bündelt. Weil Next.js einen eigenen Servereinstieg nicht zusammen mit `output: 'standalone'` unterstützt, enthält das Web-Image die Produktionsabhängigkeiten in `node_modules/`.

- **Anmeldung** ([Socket-Einstieg](src/server/realtime/socket-server.ts)): Beim Verbindungsaufbau liest der Server die vorhandene Sitzung aus dem Cookie. Ohne gültige Sitzung eines aktiven Kontos wird die Verbindung mit `unauthorized` abgewiesen, bei einem Datenbankfehler mit `unavailable`. Nur bei `unauthorized` gibt der [Client](src/ui/chat/chat-connection.tsx) auf und zeigt „Abgemeldet – bitte neu anmelden“ mit Link zur Anmeldung.
- **Origin**: Es gilt dieselbe [Regel](src/domain/same-origin.ts) wie für schreibende HTTP-Anfragen. Verbindungen mit fremder oder fehlender Origin werden abgewiesen. Der Client verbindet sich nur per WebSocket, weil Browser dabei immer die Origin senden. Ein vorgeschalteter Proxy muss WebSockets und den `Host`-Header durchreichen und bei TLS `X-Forwarded-Proto` setzen.
- **Verteiler** ([Namen](src/server/realtime/channels.ts)): Der Server ordnet jede Verbindung den Verteilern ihres Kontos, ihrer Sitzung und der lesbaren Räume zu. 1:1-Gespräche haben keinen eigenen Verteiler; ihre Nachrichten gehen an die Konto-Verteiler der beiden Teilnehmer. Mit `chat:join` kommt ein später entstandener Raum dazu; die [Chatrechte](src/domain/chat-permissions.ts) gelten auch dort, und ein unbekannter Raum sieht wie ein verbotener aus.
- **Von HTTP zu offenen Verbindungen** ([Hub](src/server/realtime/hub.ts)): Der Socket-Server hinterlegt sich prozessweit. Anwendungsfälle rufen nach dem Commit `publishToRoom`, `publishToAll`, `publishToAccount` (z. B. nach Rechte- oder Favoritenänderungen) oder `closeSession` auf. Die Zustellung kann ausfallen, ohne den Anwendungsfall scheitern zu lassen; PostgreSQL bleibt maßgeblich. Das setzt genau einen Webprozess voraus.
- **Client** ([Verbindung](src/ui/chat/chat-connection.tsx)): Die Chatansicht hält eine Verbindung, solange sie offen ist, und zeigt im Listenkopf „Verbunden“, „Verbinde …“ oder „Getrennt – neuer Versuch …“.

Nach dem Anlegen, Umbenennen, Freigeben oder Löschen eines Raums erhalten alle Verbindungen `chat:rooms` ohne Inhalt. Jeder Client lädt seine Chatliste neu und tritt neu hinzugekommenen Räumen mit `chat:join` bei.

Offene Verbindungen folgen geänderten Rechten ([Neuberechnung](src/server/realtime/refresh.ts)): Nach Änderungen an Räumen, Raumfreigaben oder Gruppenmitgliedschaften (auch in der Admin-Gruppe) berechnet der Server die Raumverteiler der betroffenen Verbindungen neu, bevor der Anwendungsfall antwortet. Eine Verbindung verlässt jeden Raum, den ihr Konto nicht mehr lesen darf, und tritt neu lesbaren bei; danach erhalten die betroffenen Konten `chat:rooms`. Dafür liest er die betroffenen Sitzungen und die Räume mit Freigaben je einmal, sodass die Zahl der Abfragen nicht mit der Zahl der Verbindungen wächst. Eine nach der Antwort gesendete Nachricht erreicht eine Verbindung ohne Leserecht also nicht mehr; nur eine Nachricht, die genau zwischen Commit und Neuberechnung verteilt wird, kann noch ankommen. Der Verlaufsabruf prüft das Leserecht ohnehin bei jeder Anfrage.

Endet eine Sitzung, trennt der Server ihre Verbindungen: beim Abmelden die der Sitzung, nach Passwortreset, Deaktivieren oder Löschen durch einen Admin alle des Kontos, nach der eigenen Passwortänderung alle außer der eigenen. Abgelaufene Sitzungen löscht der Server alle 60 Sekunden und trennt dabei ihre Verbindungen ([Server-Einstieg](src/server/main.ts)); Tests verkürzen den Takt mit `LANTERN_SESSION_SWEEP_SECONDS`.

### Chatnachrichten

Verlauf läuft über HTTP, Senden und Live-Zustellung über Socket.IO ([Anwendungsfälle](src/server/chat/messages.ts), [1:1-Gespräche](src/server/chat/direct.ts)):

- `GET /chat/rooms/[id]/messages` liefert die jüngsten 20 Nachrichten in Anzeigereihenfolge und mit `?before=<Nachrichten-ID>` die 20 davor; `complete` meldet, dass nichts Älteres existiert. Nach einem Verbindungsabbruch holt der Client mit `?since=<älteste geladene ID>` diese und alle neueren Nachrichten (höchstens 200, gelöschte mit `body: null`); `upToDate: false` heißt, dass mehr fehlt, und der Client beginnt mit der jüngsten Seite neu. `before` und `since` zugleich ergeben 400. Sitzung und Rechte prüft der Server beim erneuten Socket.IO-Handshake. Unbekannte und nicht lesbare Räume antworten gleich mit 404.
- `GET /chat/direct/[accountId]/messages` liefert ebenso den eigenen Verlauf mit dieser Person, leer, solange es kein Gespräch gibt. Das eigene, ein unbekanntes und ein deaktiviertes Konto ohne Gespräch antworten mit 404.
- `GET /chat/people` nennt für „Neuer Chat“ alle aktiven Konten außer dem eigenen, `GET /chat/list` die Chatliste: lesbare Räume und eigene 1:1-Gespräche mit letzter Nachricht, nach letzter Aktivität (ein Raum ohne Nachricht zählt mit seinem Anlegezeitpunkt, bei Gleichstand der Name). Räume nennen in `access` die eigene Stufe (`read`, `write` oder `moderate`), damit ein geöffneter Raum nach `chat:rooms` „Nur lesen“ bzw. den Löschknopf ohne Neuladen anpasst. Reihenfolge, Suche und Vorschau regeln die [Chatlistenregeln](src/domain/chat-list.ts).
- `PUT` und `DELETE` auf `/chat/rooms/[id]/favorite` bzw. `/chat/direct/[accountId]/favorite` setzen und entfernen den [Favoriten](src/server/chat/favorites.ts) des eigenen Kontos. Voraussetzung ist Lesezugriff; unbekannte, nicht lesbare und noch nicht begonnene Chats antworten mit 404. Nach dem Speichern erhalten alle Verbindungen des Kontos `chat:favorites` und laden ihre Chatliste neu, die jeden Eintrag mit `favorite` kennzeichnet. Ohne Lesezugriff erscheint ein Raum samt Favorit nicht; die gespeicherte Wahl bleibt und gilt bei erneutem Zugriff wieder.
- `chat:send` mit `{ chat, clientMessageId, body }`, wobei `chat` `{ kind: 'room', id }` oder `{ kind: 'direct', accountId }` ist, prüft Sitzung und Schreibrecht, speichert den getrimmten Text (1 bis 2000 Zeichen) und verteilt ihn erst nach dem Commit als `chat:message` mit `{ chat, message }`. Die erste Nachricht an eine Person legt das Gespräch in derselben Transaktion an. Direktnachrichten gehen an alle Verbindungen der beiden Konten und nennen sie in `participantIds`. An deaktivierte Partner kann nicht gesendet werden. Die Bestätigung ist `{ ok: true, message }` oder `{ ok: false, error }` mit `invalid`, `too-long` (über 2000 Zeichen), `not-found`, `forbidden`, `rate-limited` (siehe „Missbrauchsschutz und Sicherheitsheader“) oder `unavailable`. Bei `too-long`, `not-found`, `forbidden` und `rate-limited` nennt der Chat den Grund hinter „Nicht gesendet“.
- `DELETE /chat/rooms/[id]/messages/[messageId]` entfernt als Moderation eine Raumnachricht ([Anwendungsfall](src/server/chat/messages.ts)). Nur Admins dürfen das (sonst 403, bei nicht lesbarem Raum 404); für 1:1-Gespräche gibt es keinen Einstieg, und eine Nachricht eines anderen Chats antwortet mit 404. Die Zeile bleibt mit Absender und Zeit, der Inhalt wird gelöscht. Nach dem Speichern erhalten die Leser des Raums `chat:removed` mit `{ chat, messageId }`, zeigen „Nachricht entfernt“ und laden ihre Chatliste neu. Eine Wiederholung antwortet mit 200 und ändert nichts.
- `clientMessageId` ist eine vom Browser erzeugte UUID (Version 4). Eine Wiederholung mit derselben ID liefert die gespeicherte Nachricht, ohne sie erneut zu speichern oder zu verteilen. Der Browser führt Verlauf, Live-Nachrichten und Bestätigungen anhand der Nachrichten-ID zusammen.

### Chaträume verwalten

Unter „Verwaltung“ → „Chaträume“ (`/admin/chat-rooms`, [Ansicht](src/ui/admin/rooms-view.tsx), [Dialoge](src/ui/admin/room-dialogs.tsx)) legen Admins Räume an, benennen sie um, geben sie je Gruppe mit „Kein Zugriff“, „Lesen“ oder „Schreiben“ frei und löschen sie ([Anwendungsfälle](src/server/chat/rooms.ts)). Ein neuer Raum ist bis zur ersten Freigabe nur für Admins sichtbar. „Allgemein“ ist gesperrt, und die Admin-Gruppe bekommt keine einzelnen Freigaben, weil Admins ohnehin alles dürfen. Die Löschbestätigung nennt die Nachrichtenzahl; Raum, Freigaben, Favoriten und Nachrichten verschwinden in einer Transaktion. Die Einstiege sind `POST /admin/api/rooms` (`name`) und `POST /admin/api/rooms/[id]` mit `intent` `rename` (`name`), `grant` (`groupId`, `access`) oder `delete`.

Beispiel: „Orga-Infos“ erhält für „Teilnehmer“ die Stufe „Lesen“ und für die Orga-Gruppe „Schreiben“; ein interner Orga-Raum nur eine Freigabe für die Orga.

## PostgreSQL und Migrationen

Die Compose-Dienste verwenden PostgreSQL `17.11-alpine` und die Flyway-Open-Source-CLI `11.15.0`. PostgreSQL speichert seine Daten im Compose-Volume `postgres_data`. Flyway wartet auf die Datenbank, liest `db/migrations/` und beendet sich nach dem Migrationslauf. Danach richtet der einmalige Dienst `initialize` die Installation ein. Die Migrationen legen Konten, Gruppen, Mitgliedschaften, Aktionen, globale Gruppenfreigaben, den Installationsstatus und Sitzungen an. Ein Konto kann mehrere Sitzungen haben. Beim Löschen eines Kontos entfernt PostgreSQL seine Sitzungen.

Die Nickname-Spalte verwendet für `WHERE nickname = $1` und ihre Eindeutigkeitsprüfung dieselbe ICU-Kollation. `BWirth` und `bwirth` bezeichnen dasselbe Konto, Akzente bleiben unterscheidbar. Eine Umbenennung oder Deaktivierung erhält die Konto-ID und alle Zuordnungen. PostgreSQL verhindert das Löschen noch referenzierter Konten, Gruppen und Aktionen. [PostgreSQL-Kollationen](https://www.postgresql.org/docs/17/collation.html)

Der Chat (`V014__chat.sql`) speichert Räume (`chat_rooms`), Raumfreigaben je Gruppe mit der Stufe `read` oder `write` (`chat_room_grants`), 1:1-Gespräche (`direct_conversations`), Nachrichten beider Arten (`chat_messages`) und Favoriten je Konto (`chat_favorites`). Die Migration legt den Systemraum „Allgemein“ an; ein Trigger verhindert, dass er umbenannt oder gelöscht wird, und er kann keine Freigaben erhalten. Raumnamen sind ohne Groß-/Kleinschreibung eindeutig. Ein Gespräch speichert sein Kontenpaar geordnet (kleinere ID zuerst), damit jedes Paar höchstens ein Gespräch hat; es muss in derselben Transaktion seine erste Nachricht erhalten, sonst scheitert der Commit. Die vom Client vergebene Sende-ID ist je Absender eindeutig. Eine moderierte Raumnachricht verliert ihren Inhalt, behält aber Zeile, Absender und Zeitpunkt. Konten mit Nachrichten oder Gesprächen lassen sich nur deaktivieren; ein gelöschter Raum nimmt Freigaben, Favoriten und Nachrichten mit, eine gelöschte Gruppe ihre Raumfreigaben.

Docker und das Compose-Plugin müssen installiert sein. Vor dem ersten Start ein Datenbankpasswort und ein eigenes Admin-Startpasswort setzen, zum Beispiel in der Shell oder in einer nicht eingecheckten `.env`-Datei. Der erste Admin erhält den Nickname `Admin` und gehört zu den Standardgruppen `Teilnehmer` und `Admin`. Sein Passwort wird ausschließlich als gesalzener scrypt-Hash gespeichert. Bei späteren Starts wird das Startpasswort nicht erneut angewandt; ein inzwischen geändertes Passwort bleibt erhalten. `LANTERN_DB_NAME` und `LANTERN_DB_USER` sind optional und lauten standardmäßig `lantern`. Das PostgreSQL-Image übernimmt diese Werte beim erstmaligen Anlegen des Volumes; spätere Änderungen an den Umgebungsvariablen ändern keine bestehenden Zugangsdaten.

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

Mitgliedschaften und Freigaben referenzieren Konto-, Gruppen- und Aktionsschlüssel. Gruppenrechte addieren sich; die Installationsreferenzen bleiben bei Deaktivierung eines Kontos erhalten. Seiten und Ankündigungen bleiben auch bei deaktiviertem Autor erhalten; ein Konto mit eigenen Seiten, Ankündigungen, Kommentaren, Chatnachrichten oder 1:1-Gesprächen lässt sich nicht löschen.

Am Login verläuft der Aufruf vom [Formular](src/ui/login-form.tsx) über den [HTTP-Einstieg](src/app/login/route.ts) zur [Sitzungsverwaltung](src/server/accounts/sessions.ts). [auth-http.ts](src/app/auth-http.ts) liest die Sitzung für geschützte Seiten; die gemeinsame [Rechteprüfung](src/domain/permissions.ts) wird unter anderem im [Admin-Einstieg](src/app/admin/require-admin.ts) verwendet. Neue Einstiege nutzen [route-http.ts](src/app/route-http.ts): `withSignedInAccount` prüft Herkunft und Sitzung und fängt Fehler ab; die Route meldet Ablehnungen mit `failure(status, Meldung)`. Aufrufe der Oberfläche erhalten JSON `{ error }`, ein ohne JavaScript abgeschicktes Formular wird mit `?error=<Code>` auf seine Seite zurückgeleitet. Beispiele für die Prüfung sind die [Login-HTTP-Tests](tests/integration/login.test.ts), die [Admin-HTTP-Tests](tests/integration/admin-dashboard.test.ts) und die [Rechte-Unit-Tests](tests/unit/permissions.test.ts).

Eine Sitzung läuft 24 Stunden nach ihrer letzten Nutzung ab. Jede Seite oder Anfrage, der Verbindungsaufbau und jede Aktion im Chat zählen als Nutzung; die Verlängerung wird höchstens einmal pro Stunde gespeichert. Das Aktualisieren offener Verbindungen nach einer Rechteänderung zählt nicht. Das Cookie trägt nur das Token und hält 400 Tage, über den Ablauf entscheidet PostgreSQL.

Wer ohne Sitzung eine geschützte Seite aufruft, kommt nach der Anmeldung dorthin zurück. Der [Proxy](src/proxy.ts) reicht dafür die angefragte Adresse an `requireAccount` weiter; als Ziel gelten nur Pfade der eigenen Anwendung ([Regel](src/domain/return-path.ts)), sonst führt die Anmeldung nach „Mein Konto“.

### Missbrauchsschutz und Sicherheitsheader

- **Anmeldung**: Nach 5 Fehlversuchen innerhalb von 5 Minuten für ein Konto von einer Client-Adresse weist LANtern weitere Versuche ab, auch mit dem richtigen Passwort, und bittet zu warten. Abgewiesene Versuche verlängern die Sperre nicht, eine erfolgreiche Anmeldung setzt die Zählung zurück. Andere Adressen und Konten sind nicht betroffen, damit niemand den Admin von einem fremden Gerät aus aussperrt. Passwörter über 128 Zeichen werden ohne Prüfung abgelehnt; das gilt auch für `LANTERN_ADMIN_PASSWORD`, das deshalb höchstens 128 Zeichen haben darf.
- **Chat**: Je Konto nimmt der Server höchstens 20 `chat:send` innerhalb von 10 Sekunden an, über alle Verbindungen und Gespräche. Weitere bestätigt er mit `rate-limited` und speichert nichts.
- **Header**: Jede Antwort trägt `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'` und `X-Content-Type-Options: nosniff`; `X-Powered-By` entfällt ([`next.config.mjs`](next.config.mjs)).

Die [Grenzwerte](src/domain/rate-limit.ts) gelten prozessweit: Die [Zähler](src/server/rate-limiter.ts) liegen im Speicher des einen Webprozesses und beginnen nach einem Neustart leer. Die Client-Adresse ist die der TCP-Verbindung ([Server-Einstieg](src/server/main.ts)), `X-Forwarded-For` wird nicht ausgewertet. Hinter einem vorgeschalteten Proxy teilen sich deshalb alle Clients eine Adresse.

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

Der Migrationstest prüft in einem eigenen Compose-Projekt die Testmigrationen und die Anwendungsmigrationen mit befülltem Vorgängerstand. Weitere Systemtests und die Erstinitialisierungs-Integrationstests richten außerdem isolierte Installationen ein und prüfen Wiederholung, parallele Starts, Migrationsfehler und Persistenz nach einem Neustart. Ein internes Docker-Netz und ein nur für Tests verwendeter Browserzugang prüfen den Betrieb ohne externe Anfragen. Beim Abschluss entfernen die Tests ihre Test-Volumes. Für die Tests müssen die Images verfügbar sein oder heruntergeladen werden können. Migrationstest, Sicherung, Compose-Start und Offline-Betrieb laufen mit `npm run test:system`.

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
| Integrationstests | `npm run test:integration` | Erstinstallation, Rechte und HTTP-Einstiege mit isolierten PostgreSQL-Testdatenbanken |
| Browsertest | `npm run test:browser` | Bedienung per Tastatur, Layout und Skins im Browser prüfen |
| Systemtests | `npm run test:system` | Compose-Start, Offline-Betrieb, Sicherung/Wiederherstellung und `scripts/test-migrations.sh` |
| Prüfung ohne Datenbank | `npm run check` | Harness, Typen, Architektur und Unit-Tests |
| Vollständige Prüfung | `npm run check:full` | Zusätzlich Integrations-, Browser- und Systemtests und Build |

Die Produkttests verwenden den Node-Testläufer mit `tsx` für TypeScript und TSX. Testdateien mit der Endung `.test.ts`, `.test.tsx`, `.test.js`, `.test.mjs` oder `.test.cjs` liegen unter `tests/unit/`, `tests/integration/`, `tests/browser/` beziehungsweise `tests/system/`. Ein leerer Testbereich oder ein fehlgeschlagener Test beendet den jeweiligen Befehl mit einem Fehler. Integrations-, Browser- und Systemtests sowie `check:full` benötigen Docker Compose mit Zugriff auf den Docker-Dienst. Für Browser- und Systemtests einmalig `npx playwright install chromium` ausführen. Alternativ kann `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` auf ein vorhandenes Chromium- oder Chrome-Programm zeigen. Die LAN-Abnahmen sind als eigene Schritte im Arbeitsplan aufgeführt.

`npm run test:system` ist nötig bei Änderungen an `compose*.yaml`, `Dockerfile*`, `db/migrations/` oder den Startskripten (`scripts/start.sh`, `scripts/dev.sh`) und vor jeder LAN-Abnahme.

### Einzelne Dateien und Laufumgebung

```sh
npm run test:integration -- tests/integration/login.test.ts
```

```sh
npm run test:browser -- tests/browser/skins.test.ts
```

Integrations- und Browsertests starten über den [Testrunner](scripts/run-tests.mjs); ein direkter Aufruf mit `node --test` hat keine Testumgebung. Je Lauf entstehen ein PostgreSQL-Container mit einer migrierten und initialisierten Vorlagendatenbank, aus der jeder Test eine eigene Kopie erhält, und ein Produktions-Build, den jeder Test mit dem [Servereinstieg](src/server/main.ts) gegen seine Datenbank startet ([Laufumgebung](scripts/test-environment.mjs)). Der Build liegt unter `.cache/lantern-test-build/` und wird wiederverwendet, solange sich `src/`, `public/`, `tests/fixtures/app/`, `scripts/build-server.mjs`, Abhängigkeiten und Konfiguration nicht ändern. Seiten, die nur Tests brauchen, liegen unter `tests/fixtures/app/` und gelangen weder in `npm run build` noch ins Docker-Image. Entwicklungsserver und `.next/` bleiben unberührt. Nach einem Abbruch räumt der Lauf seine Container und Datenbanken auf; wurde er hart beendet (`kill -9`), erledigt das der nächste Lauf.

Testdateien laufen parallel: standardmäßig halb so viele wie Prozessorkerne, höchstens 6 (Systemtests höchstens 2). `LANTERN_TEST_CONCURRENCY` setzt einen anderen Wert.

### Laufzeiten

Gemessen am 03.12.2026 auf einem Rechner mit 12 Kernen und vorhandenen Docker-Images:

| Suite | Vorher | Nachher, neuer Build | Nachher, Build aus dem Cache |
| --- | --- | --- | --- |
| `test:integration` | 136 s | 58 s | 52–55 s |
| `test:browser` | 176 s (ein Test lief in eine Zeitüberschreitung) | 36 s | 29 s |
| `test:system` | in den beiden Suiten oben enthalten | 102 s | – |

