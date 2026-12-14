@AGENTS.md

## Arbeiten mit Claude Code

Die Regeln oben gelten unverändert; AGENTS.md bleibt die einzige Quelle. Dieser Abschnitt ergänzt nur, wie du in diesem Repository mit Claude Code arbeitest.

- Arbeitsplan und Produktplan liegen lokal in `planning/`. Der Ordner steht in `.gitignore` und gehört nicht zum Repository.
- Ein Auftrag ist eine offene ID aus `planning/Leetnet-Arbeitsplan.md`. `/schritt <ID>` startet ihn mit dem festen Ablauf aus `.claude/skills/schritt/SKILL.md`. Bearbeite keine weiteren IDs ungefragt.
- [docs/design-system.md](docs/design-system.md) ist die verbindliche Grundlage für jede neue Oberfläche: Tokens, Bausteine aus `src/ui/components/` und die Regeln unter „Muster“. Abweichungen werden nicht im Code beschlossen, sondern mit dem Nutzer geklärt und dann im Dokument festgehalten.
- Jede neue abschaltbare Funktion trägt sich in die Funktionsliste `src/domain/features.ts` ein (Schlüssel, abhängige Teile; Name und Beschreibung stehen in beiden Sprachen im Textmodul `features`) und prüft `isFeatureEnabled` aus `src/server/features.ts` an ihren Seiten, HTTP- und Socket.IO-Einstiegen. Das gilt auch, wenn der Auftrag es nicht erwähnt.
- Oberflächentexte immer in Deutsch und Englisch (Textmodule unter `src/domain/i18n/texts/`). Die Regel `leetnet/no-untranslated-text` meldet fest eingetragene Texte; wer die Texte einer Datei übersetzt, streicht sie aus `eslint-rules/untranslated-files.json` (ein Harness-Test verlangt das).
- Antworte dem Nutzer auf Deutsch. Technische Bezeichner, Dateinamen, Kommentare und Programmausgaben bleiben Englisch (siehe oben).
- Plane vor größeren Schritten (Schema, Rechte, Sitzungen) kurz im Plan-Modus und lies die Referenz für Login und Gruppenrechte: `src/app/login/route.ts`, `src/app/auth-http.ts`, `src/server/accounts/sessions.ts`, `src/domain/permissions.ts`, `src/app/route-http.ts` (Rahmen aller Route-Handler: Herkunft, Sitzung, Fehlerantworten), `src/app/admin/api/party-name/route.ts` und `tests/integration/admin-dashboard.test.ts`.

### Gezielt testen

Während der Änderung läuft nur die betroffene Testdatei, mit kurzer Ausgabe:

```sh
node --import tsx --test --test-reporter=dot tests/unit/permissions.test.ts
npm run test:integration -- tests/integration/login.test.ts
npm run test:browser -- tests/browser/skins.test.ts
```

Integrations- und Browsertests brauchen den Testrunner (gemeinsame Datenbank und App-Build, siehe `docs/development.md`) und Docker Compose; Browsertests zusätzlich Chromium (`npx playwright install chromium`). Die `npm run test:*`-Skripte nutzen in Claude Code über `LEETNET_TEST_REPORTER=dot` (gesetzt in `.claude/settings.json`) die kurze Ausgabe; Fehler erscheinen trotzdem vollständig.

Was am Schrittende läuft, leitet sich aus den geänderten Dateien ab: Die Tabelle in Schritt 5 von `.claude/skills/schritt/SKILL.md` ist maßgeblich, auch für Arbeit ohne `/schritt`. `npm run check:perf` braucht Docker Compose und Chromium und dauert je Messung etwa drei Minuten. Nach einem Fehlschlag laufen nur die fehlgeschlagenen Dateien erneut; die ganze Suite nur, wenn die Korrektur gemeinsam genutzten Code ändert.

Der Testrunner nimmt Dateien und Muster an, etwa `npm run test:browser -- tests/browser/chat*.test.ts`. Ansicht bzw. Bereich und Testdateien (Muster relativ zu `tests/browser/` und `tests/integration/`, Endung `.test.ts`):

| Bereich | Browsertests | Integrationstests |
| --- | --- | --- |
| Chat und Räume | `chat*`, `language-chat`, `admin-rooms` | `chat-*`, `admin-rooms`, `room-names`, `*unread`, `read-state` |
| Dateien | `files*`, `admin-files`, `language-files` | `files-*` |
| Turniere und Programm | `tournament*`, `schedule`, `language-tournaments` | `tournament*`, `*schedule` |
| Ankündigungen | `announcement*`, `admin-announcements`, `content-entries`, `language*content` | `*announcement*`, `content-lists` |
| Seiten und Editor | `page-*`, `editor-*`, `content-entries` | `page*`, `content-lists`, `legacy-post-addresses` |
| Verwaltung und Gruppen | `admin-*`, `language-admin*`, `group-colors`, `party-name`, `features`, `permissions` | `admin-*`, `group-*`, `party-name`, `features`, `feature-gates`, `permissions-overview` |
| Teilnehmer, Konto und Sitzplatz | `participant*`, `account-page`, `profile`, `seat` | `participant*`, `account-settings`, `profile`, `seat` |
| Startseite und Navigation | `home-page`, `navigation`, `app-sidebar`, `status-pages` | `home-*` |
| Benachrichtigungen | `notification*`, `toasts` | `notifications` |

Passt ein Bereich nicht, findet `grep -l "<Adresse>" tests/browser/*.ts tests/integration/*.ts` die Dateien.

### Kontingent schonen

- Eine Sitzung pro Arbeitsplan-ID. Nach der Übergabe nicht in derselben Sitzung mit der nächsten ID weitermachen.
- Lies nur die Dateien, die der Schritt berührt. `package-lock.json`, `tsconfig.tsbuildinfo`, `node_modules/` und `.next/` sind gesperrt.
- Volle Testsuiten nur am Ende des Schritts, nicht nach jeder Änderung.
- Große Dokumente (Arbeitsplan, Produktplan, `docs/design-system.md`, die Dokumente unter `docs/`) nie ganz lesen: Überschrift oder ID per Grep finden, dann nur diesen Bereich mit Offset und Limit. Für Gestaltung reicht meist `docs/design-checkliste.md`.
- Breite Suchen über viele Dateien an den Explore-Subagenten geben; in den eigenen Kontext kommt nur das Ergebnis.
- Diffs erst mit `git diff --stat`, dann je Datei; Logs nur mit `--tail` (etwa `docker compose logs --tail=100 web`); keine großen Ausgaben ungefiltert in den Kontext.
- `planning/arbeitsplan-archiv.md`, alte Review-Ordner und Testberichte sind gesperrt; sie werden für die Arbeit nicht gebraucht.
- Der Agent `architektur-review` läuft nur bei Schritten mit „Plan mit Opus“ oder Opus.
- Der Agent `ui-review` (Sonnet) läuft einmal je Schritt mit Oberfläche, nachdem `npm run ui:screenshots -- <Ansicht>...` die betroffenen Ansichten aufgenommen hat (Syntax in `tests/ui-review/capture.ts`). Er sieht sich nur eine Auswahl der Bilder an (Standard-Skin bei 1280 und 390 px, CS 1.6 bei 1280 px, MMO und RTS nur bei Skin-Änderungen).

### Grenzen

- `README.md` nicht anfassen. Technische Änderungen kommen in das passende Dokument unter `docs/` (Übersicht in `docs/technik.md`): Befehle und Tests nach `development.md`, Konfiguration und Betrieb nach `operations.md`, Datenmodell und Protokolle nach `architecture.md`, Verhalten der Oberfläche nach `features.md`, Sprachen nach `i18n.md`, was Ausrichter betrifft nach `installation.md`. Ab Schritt 0.8-16a gilt wieder: README nur ändern, wenn es wichtige neue Informationen für Nutzer oder Ausrichter gibt.

- Kein `git commit` und kein `git push` ohne ausdrücklichen Auftrag.
- Eine ausgelieferte Migration in `db/migrations/` wird nie verändert, nur durch eine Folgemigration korrigiert.
- `.env`-Dateien nicht lesen; sie enthalten Passwörter.
- LAN-Abnahmen mit zweitem Rechner oder echtem TS3-Server kann Claude nicht selbst durchführen. Halte sie offen und beschreibe, was der Nutzer prüfen muss.
