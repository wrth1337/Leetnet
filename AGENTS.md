# Arbeiten an Leetnet

Nimm den beauftragten Schritt aus dem Arbeitsplan und lies den zugehörigen Abschnitt im Produktplan. Der Produktplan beschreibt das Verhalten, der Arbeitsplan die Abnahme. Setze den kleinsten vollständigen Ablauf durch Oberfläche, Backend und Speicherung um, den dieser Schritt braucht. Die vorhandene Lösung für Login und Gruppenrechte dient ab v0.1 als Referenz für spätere Features. Beide liegen in `planning/` (`Leetnet-Produktplan.md`, `Leetnet-Arbeitsplan.md`), lokal und nicht im Repository.

## Wo gehört eine Änderung hin?

| Ort | Verantwortung | Beispiel |
| --- | --- | --- |
| `src/app/` | Next.js-Einstiege, Routing und Zusammensetzen von UI und Serveraufrufen | Eine Seite lädt den Beitrag und übergibt die für die Anzeige nötigen Felder. |
| `src/ui/` | React-Komponenten, Interaktion und Darstellung, bei Bedarf nach Feature gegliedert | Das Chatfenster zeigt Nachrichten und löst „Senden“ aus. |
| `src/server/` | Sitzungen, Anwendungsfälle, validierte Ein- und Ausgaben, Datenbank und weitere I/O | Der Chat prüft das Konto, speichert eine Nachricht und verteilt sie nach dem Commit. |
| `src/domain/` | Fachregeln, die mit gewöhnlichen TypeScript-Werten auskommen | Eine Funktion entscheidet aus Gruppenfreigaben und angeforderter Aktion, ob das Konto schreiben darf. |

Lege Verzeichnisse mit ihrem ersten echten Anwendungsfall an. Halte zusammengehöriges Verhalten innerhalb des jeweiligen Bereichs beim Feature. Extrahiere eine Funktion, wenn sie eine benennbare Entscheidung enthält oder bereits benötigtes Verhalten teilt. Ein lesbarer Aufruf vom Einstieg bis zum Ergebnis ist das Ziel. Prüfe vor einer neuen Basisklasse, einem Repository-Interface oder einem globalen Store, welche konkrete Kopplung sich dadurch löst.

Verwende Englisch für technische Bezeichner, Dateinamen, Routen, Kommentare und Programmausgaben. Die Texte in der Weboberfläche sind Deutsch.

In Dokumenten für Menschen (`README.md`, `docs/`) stehen in Sätzen keine Semikolons. Trenne stattdessen in zwei Sätze oder verbinde mit Komma, „und“, „denn“ oder einem Doppelpunkt. In Code, Codeblöcken und Inline-Code bleiben sie erlaubt.

### Frontend

- Halte Zustand beim Feature, das ihn verändert. Leite Filter, Zähler und Sichtbarkeit aus den vorhandenen Daten ab. Kapsle Socket-Abonnements und deren Aufräumen an einer Stelle. Nach erneutem Öffnen darf eine Nachricht nur einmal erscheinen.
- Jeder Oberflächentext entsteht in Deutsch und Englisch: als Eintrag in den Textmodulen unter `src/domain/i18n/texts/` (je Bereich `<bereich>.de.ts` und `.en.ts`), nie fest in JSX oder in einer Komponente. Das gilt für sichtbare Texte, `aria-label`, Tooltips, Platzhalter, Fenstertitel, Meldungen und Fehlertexte der Server. Die ESLint-Regel `leetnet/no-untranslated-text` prüft `src/ui/` und `src/app/`; die noch nicht übersetzten Dateien stehen in `eslint-rules/untranslated-files.json`, und jeder Übersetzungsschritt streicht seine Dateien daraus. Aufbau und Schlüsselregeln: [`docs/i18n.md`](docs/i18n.md).
- Verwende semantische Bedienelemente, beschriftete Felder und sichtbaren Tastaturfokus. Ladezustand, leeres Ergebnis, fehlendes Recht und Speicherfehler sollen für den Nutzer unterscheidbar sein. Prüfe den betroffenen Ablauf mit der Tastatur.
- Jedes Feature mit Oberfläche hat einen sichtbaren Einstieg über Navigation, Verwaltung oder einen Knopf an passender Stelle. Eine Seite, die nur über ihre direkte Adresse erreichbar ist, gilt als nicht fertig. Browsertests erreichen das Feature über diesen Klickweg.
- Formulare, Dialoge und Navigation verwenden gemeinsame Komponenten und den lokalen Skin. CSS, Schriften und Bilder müssen beim ersten Aufruf ohne Internet verfügbar sein.

### Backend und Fachlogik

- HTTP-Handler und Socket.IO-Ereignisse übersetzen Eingaben in denselben Anwendungsfall, wenn sie dieselbe Aktion auslösen. Validiere fremde Daten am Einstieg und bestimme das handelnde Konto aus der Sitzung. Prüfe Gruppenrechte an der betroffenen Ressource auch dann, wenn die UI bereits einen Knopf ausgeblendet hat.
- Halte Persistenz und Transport aus reinen Regeln heraus. Übergebe dem Browser nur die Felder, die er braucht. Markiere Servermodule mit Zugangsdaten oder Datenbankzugriff in Next.js als serverseitig.
- Sichere Eindeutigkeit und zusammengehörige Schreibvorgänge in PostgreSQL ab. Betrachte Wiederholungen und Abbrüche dort, wo sie Zustände verändern. Beispiel: Der Socket-Versand folgt auf den erfolgreichen Commit. Scheitert er danach, bleibt der Verlauf aus der Datenbank wiederherstellbar.
- Jede neue abschaltbare Funktion trägt sich in die Funktionsliste `src/domain/features.ts` ein (Schlüssel, abhängige Teile; Name und Beschreibung stehen in beiden Sprachen im Textmodul `features`) und prüft `isFeatureEnabled` aus `src/server/features.ts` an ihren Seiten, HTTP- und Socket.IO-Einstiegen.

### PostgreSQL-Schema und Migrationen

- Entwirf das Datenmodell vom Anwendungsfall aus. Halte für jede neue Beziehung fest, wie viele Datensätze miteinander verbunden sein dürfen, was eindeutig sein muss und was bei Deaktivierung oder Löschung erhalten bleibt. Beispiel: Ein deaktiviertes Konto bleibt als Autor seiner Beiträge referenzierbar.
- Verwende stabile Konto- und Gruppen-IDs als Fremdschlüssel. Eine Mitgliedschaft wird durch das Paar aus Konto und Gruppe eindeutig. PostgreSQL sichert solche Regeln mit Primär- und Fremdschlüsseln, `UNIQUE`, `NOT NULL` oder `CHECK`. Leite zusätzliche Indizes aus tatsächlichen Abfragen ab, etwa für die letzten 20 Nachrichten eines Gesprächs. [PostgreSQL-Constraints](https://www.postgresql.org/docs/current/ddl-constraints.html)
- Gib einem Feature seine Tabellen und Beziehungen, sobald es umgesetzt wird. Globale Gruppenrechte haben stabile Aktionsschlüssel. Raum- und Kategorie-Freigaben referenzieren in der jeweiligen Version ihren konkreten Raum bzw. ihre Kategorie. So erkennt PostgreSQL verwaiste Freigaben. Ein weiteres Feature kann mit eigenen Tabellen und denselben Konto- und Gruppen-IDs beginnen.
- Halte Schemaänderungen als versioniertes PostgreSQL-SQL in `db/migrations/` fest, etwa `V004__site_settings.sql`. Flyway ist der einzige Schreiber für Schemaänderungen. Eine bereits ausgelieferte Migration erhält bei einer Korrektur eine neue Folgemigration. Das über Compose gesetzte Admin-Passwort verarbeitet die Erstinitialisierung der Anwendung. [Flyway-Migrationshistorie](https://documentation.red-gate.com/flyway/flyway-concepts/migrations/flyway-schema-history-table)
- Prüfe Schemaänderungen gegen echtes PostgreSQL sowohl auf einer leeren Datenbank als auch ab einem befüllten Vorgängerstand. Kommt ein Pflichtfeld hinzu, lege fest, welchen fachlich richtigen Wert vorhandene Datensätze erhalten, befülle sie und setze erst dann die neue Bedingung durch. Der Test prüft anschließend Daten und Beziehungen.

## Tests und Übergabe

- Prüfe Fachregeln mit konkreten Ergebnissen, einschließlich einer Ablehnung oder eines Grenzfalls. Ein Test für Rechteentzug soll z. B. unterscheiden, ob eine zweite Gruppe das Recht weiterhin gewährt.
- Teste Gruppenrechte über den echten HTTP- bzw. Socket-Einstieg, Nebenläufigkeit mit PostgreSQL und Dateistreams auf einem temporären Dateisystem. Nutze eine isolierte Testdatenbank. Nutze steuerbare Zeit für den TS3-Abfragezyklus. Gezielte Browsertests prüfen die Bedienung wichtiger Abläufe.
- Führe während der Änderung zuerst den betroffenen Test aus. Für die Übergabe gelten die zum Entwicklungsstand passenden Befehle aus [`docs/development.md`](docs/development.md) und die Abnahme der jeweiligen Arbeitsplan-ID. Der Harness prüft Importgrenzen, Typen und Hooks. Prüfe beim Lesen des Diffs zusätzlich, ob eine Fachentscheidung doppelt vorkommt und ob ein Fehlerfall den Nutzer oder die Daten in einem unklaren Zustand lässt.
- Schritte mit neuen Seiten, Datenbankabfragen oder Live-Ereignissen prüfen das Leistungsbudget: Neue Seiten und HTTP-Einstiege kommen in `tests/perf/targets.ts`, und `npm run check:perf` muss bestehen. Ein Budget wird nur mit Begründung in `docs/performance.md` geändert.
- Hake nur nachgewiesene Schritte ab. Nenne bei der Übergabe ID, Prüfbefehl und Ergebnis. Ist für die LAN-Abnahme ein zweiter Rechner oder ein echter TS3-Server nötig und noch ungetestet, halte genau diese Abnahme offen. [Prüfbefehle](docs/development.md#tests-und-harness)
