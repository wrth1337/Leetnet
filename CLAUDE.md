@AGENTS.md

## Arbeiten mit Claude Code

Die Regeln oben gelten unverändert; AGENTS.md bleibt die einzige Quelle. Dieser Abschnitt ergänzt nur, wie du in diesem Repository mit Claude Code arbeitest.

- Ein Auftrag ist eine offene ID aus [LANtern-Arbeitsplan.md](LANtern-Arbeitsplan.md). `/schritt <ID>` startet ihn mit dem festen Ablauf aus `.claude/skills/schritt/SKILL.md`. Bearbeite keine weiteren IDs ungefragt.
- Antworte dem Nutzer auf Deutsch. Technische Bezeichner, Dateinamen, Kommentare und Programmausgaben bleiben Englisch (siehe oben).
- Plane vor größeren Schritten (Schema, Rechte, Sitzungen) kurz im Plan-Modus und lies die Referenz für Login und Gruppenrechte: `src/app/login/route.ts`, `src/app/auth-http.ts`, `src/server/accounts/sessions.ts`, `src/domain/permissions.ts`, `src/app/route-http.ts` (Rahmen aller Route-Handler: Herkunft, Sitzung, Fehlerantworten), `src/app/admin/api/party-name/route.ts` und `tests/integration/admin-dashboard.test.ts`.

### Gezielt testen

Während der Änderung läuft nur die betroffene Testdatei, mit kurzer Ausgabe:

```sh
node --import tsx --test --test-reporter=dot tests/unit/permissions.test.ts
npm run test:integration -- tests/integration/login.test.ts
npm run test:browser -- tests/browser/skins.test.ts
```

Integrations- und Browsertests brauchen den Testrunner (gemeinsame Datenbank und App-Build, siehe README) und Docker Compose; Browsertests zusätzlich Chromium (`npx playwright install chromium`). Die `npm run test:*`-Skripte nutzen in Claude Code über `LANTERN_TEST_REPORTER=dot` (gesetzt in `.claude/settings.json`) die kurze Ausgabe; Fehler erscheinen trotzdem vollständig. Am Schrittende gelten je einmal `npm run check`, `npm run test:integration` und `npm run test:browser`. `npm run test:system` nur bei Änderungen an `compose*.yaml`, `Dockerfile*`, `db/migrations/` oder den Startskripten und vor jeder LAN-Abnahme.

### Kontingent schonen

- Eine Sitzung pro Arbeitsplan-ID. Nach der Übergabe nicht in derselben Sitzung mit der nächsten ID weitermachen.
- Lies nur die Dateien, die der Schritt berührt. `package-lock.json`, `tsconfig.tsbuildinfo`, `node_modules/` und `.next/` sind gesperrt.
- Volle Testsuiten nur am Ende des Schritts, nicht nach jeder Änderung.
- Der Agent `architektur-review` läuft nur bei Schritten mit „Plan mit Opus“ oder Opus.

### Grenzen

- Kein `git commit` und kein `git push` ohne ausdrücklichen Auftrag.
- Eine ausgelieferte Migration in `db/migrations/` wird nie verändert, nur durch eine Folgemigration korrigiert.
- `.env`-Dateien nicht lesen; sie enthalten Passwörter.
- LAN-Abnahmen mit zweitem Rechner oder echtem TS3-Server kann Claude nicht selbst durchführen. Halte sie offen und beschreibe, was der Nutzer prüfen muss.
