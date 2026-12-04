---
name: schritt
description: Bearbeitet genau einen Schritt (z. B. 0.1-13) aus LANtern-Arbeitsplan.md von der Umsetzung bis zur Abnahme und Übergabe.
argument-hint: "<Arbeitsplan-ID, z. B. 0.1-13>"
disable-model-invocation: true
---

Bearbeite Schritt **$ARGUMENTS** aus LANtern-Arbeitsplan.md. Arbeite sparsam mit Kontext: Lies nur die Dateien, die der Schritt berührt, und Arbeitsplan und Produktplan nur in den betroffenen Abschnitten.

1. **Einlesen.** Lies den Eintrag $ARGUMENTS im Arbeitsplan samt Unterpunkten und den zugehörigen Versionsabschnitt in LANtern-Produktplan.md. Der Produktplan beschreibt das Verhalten, der Arbeitsplan die Abnahme. Ist der Schritt bereits `[x]` oder hängt er von einem offenen früheren Schritt ab, sag das und frag nach, bevor du weitermachst.
2. **Modell prüfen.** Vergleiche die Markierung des Schritts mit dem aktuellen Modell. Bei „Plan mit Opus“ sollte `opusplan` aktiv sein, bei „Opus“ Opus. Passt es nicht, weise in einem Satz auf `/model` hin und warte auf die Antwort des Nutzers. Bei Sonnet- oder Haiku-Schritten unter einem stärkeren Modell genügt ein Hinweis; arbeite dann weiter.
3. **Planen.** Bei „Plan mit Opus“ und bei Opus-Schritten: Lege im Plan-Modus Datenmodell und Constraints, Ablauf vom Einstieg bis zur Speicherung, Ort jeder neuen Datei, Fehler- und Abbruchfälle und die Tests fest. Vergleiche dazu mit der Referenz für Login und Gruppenrechte. Lass den Plan vom Nutzer bestätigen. Bei anderen Schritten genügt ein kurzer Blick auf die betroffenen Dateien.
4. **Umsetzen.** Baue den kleinsten vollständigen Ablauf durch UI, Server und Speicherung, den der Schritt verlangt, nach den Regeln in AGENTS.md. Oberflächen folgen verbindlich `docs/design-system.md`. Schemaänderungen als neue Flyway-Migration `db/migrations/V###__name.sql` mit der nächsten freien Nummer.
5. **Testen.** Schreibe die im Schritt geforderten Tests. Hat der Schritt eine Oberfläche, erreicht ihr Browsertest das Feature über den sichtbaren Einstieg (Navigation, Verwaltung, Knopf), nicht über die direkte Adresse. Während der Arbeit nur den betroffenen Test einzeln ausführen (Befehle in CLAUDE.md). Die vollen Suiten erst am Ende und je einmal: `npm run check`, `npm run test:integration` und `npm run test:browser`; `npm run test:system` nur bei Änderungen an `compose*.yaml`, `Dockerfile*`, `db/migrations/` oder den Startskripten und vor jeder LAN-Abnahme. Scheitert derselbe Test nach drei Anläufen, stopp und berichte (siehe unten), statt weiter zu probieren.
6. **Diff lesen.** Prüfe selbst, ob jede neue Seite über die Oberfläche erreichbar ist, ob eine Fachentscheidung doppelt vorkommt, ob Rechte serverseitig an der Ressource geprüft werden und ob ein Fehlerfall Nutzer oder Daten in einem unklaren Zustand lässt.
7. **UI-Review.** Bei jedem Schritt mit Oberfläche, unabhängig vom Modell (der Diff ändert etwas Sichtbares: `src/ui/`, Seiten und Layouts unter `src/app/`, Skins): Nimm die betroffenen Ansichten auf, z. B. `npm run ui:screenshots -- /admin/participants participant:/chat/rooms/1 'participant:/>>Menü' '/admin/chat-rooms>>Raum anlegen'`. Ein Lauf ersetzt die vorigen Bilder, nenne deshalb alle Ansichten und neuen Zustände (Dialog, Menü, Detailpanel, leer) in einem Aufruf; Rollen, Klicks und Testdaten beschreibt `tests/ui-review/capture.ts`. Braucht eine neue Ansicht Daten, ergänze sie dort. Lass dann den Agenten `ui-review` mit der ID $ARGUMENTS, den Änderungen an der Oberfläche und den aufgenommenen Ansichten prüfen. Behebe jeden Punkt unter „Muss behoben werden“, nimm die Ansichten erneut auf und prüfe die Bilder selbst; den Agenten startest du kein zweites Mal. Ohne Oberfläche entfällt das UI-Review.
8. **Review.** Nur bei „Plan mit Opus“ und Opus-Schritten: Lass den Agenten `architektur-review` mit der ID $ARGUMENTS den Diff prüfen. Behebe jeden Punkt unter „Muss behoben werden“, führe die betroffenen Tests erneut aus und nenne die übrigen Vorschläge in der Übergabe. Bei allen anderen Schritten entfällt das Review.
9. **Abhaken.** Setze `[ ]` → `[x]` nur, wenn das Verhalten über den vorgesehenen Einstieg funktioniert und alle Prüfungen erfolgreich gelaufen sind. Ist ein Teil nur im echten LAN prüfbar, lass das Kästchen offen und ergänze einen eingerückten Unterpunkt „Lokal nachgewiesen: … Offen bleibt: …“. Passe die README an, wenn sich Befehle, Konfiguration oder Datenmodell geändert haben.
10. **Übergabe.** Schließe mit genau diesem Format:

   - **ID:** $ARGUMENTS – erledigt / teilweise (Grund)
   - **Prüfbefehle:** jeder ausgeführte Befehl mit Ergebnis (z. B. „`npm run check` – 42 Tests bestanden“)
   - **UI-Review:** Urteil und offene Abweichungen, oder „entfällt“
   - **Review:** Urteil und offene Vorschläge, oder „entfällt“
   - **Offen:** was der Nutzer selbst prüfen muss, sonst „nichts“
   - **Nächste offene ID:** mit Modellmarkierung

Committe nicht, solange der Nutzer es nicht verlangt. Hängst du fest, beschreibe fehlgeschlagenen Test, beobachtetes Verhalten und betroffene Datei, damit eine neue Sitzung mit stärkerem Modell dort weitermachen kann.
