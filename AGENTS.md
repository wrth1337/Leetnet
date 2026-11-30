# Arbeiten an LANtern

Nimm den beauftragten Schritt aus dem Arbeitsplan und lies den zugehörigen Abschnitt im Produktplan. Der Produktplan beschreibt das Verhalten, der Arbeitsplan die Abnahme. Setze den kleinsten vollständigen Ablauf durch Oberfläche, Backend und Speicherung um, den dieser Schritt braucht. Die vorhandene Lösung für Login und Gruppenrechte dient ab v0.1 als Referenz für spätere Features. [Produktplan](LANtern-Produktplan.md) · [Arbeitsplan](LANtern-Arbeitsplan.md)

## Wo gehört eine Änderung hin?

| Ort | Verantwortung | Beispiel |
| --- | --- | --- |
| `src/app/` | Next.js-Einstiege, Routing und Zusammensetzen von UI und Serveraufrufen | Eine Seite lädt den Beitrag und übergibt die für die Anzeige nötigen Felder. |
| `src/ui/` | React-Komponenten, Interaktion und Darstellung, bei Bedarf nach Feature gegliedert | Das Chatfenster zeigt Nachrichten und löst „Senden“ aus. |
| `src/server/` | Sitzungen, Anwendungsfälle, validierte Ein- und Ausgaben, Datenbank und weitere I/O | Der Chat prüft das Konto, speichert eine Nachricht und verteilt sie nach dem Commit. |
| `src/domain/` | Fachregeln, die mit gewöhnlichen TypeScript-Werten auskommen | Eine Funktion entscheidet aus Gruppenfreigaben und angeforderter Aktion, ob das Konto schreiben darf. |

Lege Verzeichnisse mit ihrem ersten echten Anwendungsfall an. Halte zusammengehöriges Verhalten innerhalb des jeweiligen Bereichs beim Feature. Extrahiere eine Funktion, wenn sie eine benennbare Entscheidung enthält oder bereits benötigtes Verhalten teilt. Ein lesbarer Aufruf vom Einstieg bis zum Ergebnis ist das Ziel. Prüfe vor einer neuen Basisklasse, einem Repository-Interface oder einem globalen Store, welche konkrete Kopplung sich dadurch löst.

### Frontend

- Halte Zustand beim Feature, das ihn verändert. Leite Filter, Zähler und Sichtbarkeit aus den vorhandenen Daten ab. Kapsle Socket-Abonnements und deren Aufräumen an einer Stelle. Nach erneutem Öffnen darf eine Nachricht nur einmal erscheinen.
- Verwende semantische Bedienelemente, beschriftete Felder und sichtbaren Tastaturfokus. Ladezustand, leeres Ergebnis, fehlendes Recht und Speicherfehler sollen für den Nutzer unterscheidbar sein. Prüfe den betroffenen Ablauf mit der Tastatur.
- Formulare, Dialoge und Navigation verwenden gemeinsame Komponenten und den lokalen Skin. CSS, Schriften und Bilder müssen beim ersten Aufruf ohne Internet verfügbar sein.

### Backend und Fachlogik

- HTTP-Handler und Socket.IO-Ereignisse übersetzen Eingaben in denselben Anwendungsfall, wenn sie dieselbe Aktion auslösen. Validiere fremde Daten am Einstieg und bestimme das handelnde Konto aus der Sitzung. Prüfe Gruppenrechte an der betroffenen Ressource auch dann, wenn die UI bereits einen Knopf ausgeblendet hat.
- Halte Persistenz und Transport aus reinen Regeln heraus. Übergebe dem Browser nur die Felder, die er braucht. Markiere Servermodule mit Zugangsdaten oder Datenbankzugriff in Next.js als serverseitig.
- Sichere Eindeutigkeit und zusammengehörige Schreibvorgänge in PostgreSQL ab. Betrachte Wiederholungen und Abbrüche dort, wo sie Zustände verändern. Beispiel: Der Socket-Versand folgt auf den erfolgreichen Commit. Scheitert er danach, bleibt der Verlauf aus der Datenbank wiederherstellbar.

## Tests und Übergabe

- Prüfe Fachregeln mit konkreten Ergebnissen, einschließlich einer Ablehnung oder eines Grenzfalls. Ein Test für Rechteentzug soll z. B. unterscheiden, ob eine zweite Gruppe das Recht weiterhin gewährt.
- Teste Gruppenrechte über den echten HTTP- bzw. Socket-Einstieg, Nebenläufigkeit mit PostgreSQL und Dateistreams auf einem temporären Dateisystem. Nutze eine isolierte Testdatenbank. Nutze steuerbare Zeit für den TS3-Abfragezyklus. Gezielte Browsertests prüfen die Bedienung wichtiger Abläufe.
- Führe während der Änderung zuerst den betroffenen Test aus. Für die Übergabe gelten die zum Entwicklungsstand passenden Befehle der README und die Abnahme der jeweiligen Arbeitsplan-ID. Der Harness prüft Importgrenzen, Typen und Hooks. Prüfe beim Lesen des Diffs zusätzlich, ob eine Fachentscheidung doppelt vorkommt und ob ein Fehlerfall den Nutzer oder die Daten in einem unklaren Zustand lässt.
- Hake nur nachgewiesene Schritte ab. Nenne bei der Übergabe ID, Prüfbefehl und Ergebnis. Ist für die LAN-Abnahme ein zweiter Rechner oder ein echter TS3-Server nötig und noch ungetestet, halte genau diese Abnahme offen. [Prüfbefehle](README.md)
