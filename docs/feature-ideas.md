# Feature-Ideen für LANtern (0.6-02)

Stand: 8. Dezember 2026, nach v0.5 und den Schritten 0.6-01a bis 0.6-01d. Bewertet aus Sicht von Orga, Küche und Teilnehmern einer LAN-Party mit etwa 60 Personen ohne Internet. Grundlage sind [Produktplan](../LANtern-Produktplan.md), [Arbeitsplan](../LANtern-Arbeitsplan.md) und der heutige Code. Kein Code; der Nutzer wählt aus, daraus entsteht eine eigene Version.

## Auswahl des Nutzers

Am 8. Dezember 2026 gewählt und als v0.7 in [Produktplan](../LANtern-Produktplan.md) und [Arbeitsplan](../LANtern-Arbeitsplan.md) eingetragen:

- Zeitplan/Programm (1), mit Abschnitt auf der Startseite.
- Turniersystem (2) mit Selbstanmeldung, für einfache Spiele wie Riesen-Jenga ebenso wie für CS2 5 gegen 5; welche Turniersysteme (K.-o., Schweizer System usw.) kommen, klärt 0.7-08.
- Übersicht aller Ankündigungen (6) mit Navigationseintrag. Die Ablaufzeit (7) entfällt.
- Seiten-Berechtigungen (4).
- Konten in Mengen anlegen (8) per CSV-Import.
- Profile: Ein Klick auf einen Personennamen öffnet das Profil (neu gewünscht), dazu die Platzbezeichnung am Konto (9, Stufe 1).
- Bilder auf Seiten (5) sind als IMG-01 zurückgestellt.

Nicht gewählt: Essensbestellung (3), Online-Status (10), Umfragen (11), Spieleserver-Liste (12), TeamSpeak (13, bleibt zurückgestellt), Uploads aus dem Chat (14), Erwähnungen (15), Ablagen je Turnier (16, Frage in 0.7-08), Hilfe-Anfragen (17), Fundbüro (18).

## Bewertungsmaßstab

- **Nutzen:** hoch, mittel oder gering, gemessen daran, wie oft und wie dringend Orga oder Teilnehmer es während der Veranstaltung brauchen und ob es heute nur umständlich geht (Zettel, Zuruf, Ankündigung).
- **Aufwand:** S (ein Schritt, keine oder eine kleine Migration), M (zwei bis vier Schritte, eigenes Datenmodell, eine neue Ansicht), L (eigene Version: mehrere Ansichten, neue Rechte, Live-Aktualisierung, viele Zustände).
- **Risiko:** was schiefgehen kann (Rechte, Datenschutz, Zeit, Nebenläufigkeit, Umfang) und wie groß die Gefahr ist.
- **Abhängigkeiten:** vorhandene Bausteine, auf die die Idee aufsetzt, oder Ideen, die vorher kommen sollten.
- **Version:** v0.6 ist mit Downloads, Installation und Skins noch offen. Neue Features beginnen daher frühestens mit v0.7; die Vorschläge unten bündeln sie zu Versionen.

## Übersicht

| # | Idee | Nutzen | Aufwand | Risiko | Version |
| --- | --- | --- | --- | --- | --- |
| 1 | Zeitplan/Programm | hoch | M | gering | v0.7 |
| 2 | Turnierplan und Brackets | hoch | L | hoch | v0.8 |
| 3 | Essensbestellung der Küche | hoch | L | mittel | v0.9 |
| 4 | Seiten-Berechtigungen | hoch | M | hoch | v0.7 |
| 5 | Bilder auf Seiten | hoch | M | mittel | v0.7 |
| 6 | Übersicht aller Ankündigungen | mittel | S | gering | v0.7 |
| 7 | Ankündigungen mit Ablaufzeit | mittel | S | gering | v0.7 |
| 8 | Konten in Mengen anlegen, Zugangszettel *(neu)* | hoch (Orga) | S–M | mittel | v0.7 |
| 9 | Sitzplan mit Platznummern | mittel | S (Nummer) / M (Plan) | gering | v0.7 / später |
| 10 | Online-Status | mittel | S–M | mittel | v0.7 |
| 11 | Umfragen | mittel | M | gering | v0.9 |
| 12 | Spieleserver-Liste mit Status | mittel–hoch | M (manuell) / L (Abfrage) | mittel | v0.8 |
| 13 | Wiederaufnahme von TeamSpeak | mittel | M | mittel | v0.8 (mit 12) |
| 14 | Mehrfach-Uploads aus dem Chat | mittel | M | mittel | später |
| 15 | Erwähnungen in Räumen *(neu)* | mittel | M | gering | später |
| 16 | Ablagen je Turnier | gering | S | gering | in 2 aufgehen |
| 17 | Hilfe-Anfragen an die Orga *(neu)* | mittel | M | gering | später |
| 18 | Fundbüro | gering | S | gering | nicht umsetzen |

## Die Ideen im Einzelnen

### 1 · Zeitplan/Programm

- **Was:** Die Orga pflegt Programmpunkte mit Titel, Beginn, optionalem Ende, Ort und kurzer Beschreibung (Einlass, Turnierbeginn, Essen, Nachtruhe, Abbau). Eine Seite „Programm“ zeigt sie nach Tagen gegliedert; die Startseite erhält „Jetzt und gleich“ mit dem laufenden und den nächsten zwei Punkten.
- **Nutzen:** hoch. Die häufigste Frage auf einer LAN ist „Wann geht … los?“. Heute steht das in einer Seite oder Ankündigung und veraltet bei jeder Verschiebung. Liefert die in 0.5-04 vorgemerkten Turnierzeiten für die Startseite.
- **Aufwand:** M. Eine Tabelle `schedule_items`, ein globales Recht „Programm pflegen“ (Muster `grantableActions`), Verwaltung als Liste mit Detailpanel, eine Leseansicht, ein Startseitenabschnitt. Erinnerungen vor Beginn per Glocke wären eine spätere Erweiterung (braucht einen Zeitgeber im Server).
- **Risiko:** gering. Die Serveruhr ist maßgeblich; im LAN ohne Internet kann sie falsch gehen. Die Verwaltung sollte die Serverzeit anzeigen. Verschiebungen sollten live ankommen, damit niemand einen alten Stand liest.
- **Abhängigkeiten:** keine; Turniere (2) und Essensbestellung (3) können ihre Zeiten später hier eintragen.

### 2 · Turnierplan und Brackets

- **Was:** Turniere mit Spiel, Modus (zuerst K.-o.-System, danach Gruppenphase/Jeder gegen jeden), Anmeldung von Einzelspielern oder Teams, Setzliste, Turnierbaum, Ergebniseingabe und Startzeiten je Runde. Die Startseite zeigt die nächsten Spiele des eigenen Teams.
- **Nutzen:** hoch. Turniere sind auf vielen LANs der Kern des Programms; heute laufen sie über Papier, Whiteboard oder externe Dienste, die offline nicht erreichbar sind.
- **Aufwand:** L. Neues Datenmodell (Turnier, Teilnehmer bzw. Team mit Mitgliedern, Spiel, Ergebnis), Rechte („Turniere leiten“ global, Ergebnis melden je Team), Bracket-Darstellung, die auch bei 390 px bedienbar ist, Live-Aktualisierung per Socket.IO. Sinnvoll in zwei Stufen: (a) Anmeldung, K.-o.-Baum, Ergebnis durch die Turnierleitung; (b) Gruppenphase, Doppel-K.-o., Ergebnismeldung durch Teams mit Bestätigung der Gegenseite.
- **Risiko:** hoch, vor allem durch Umfang. Freilose bei ungerader Teilnehmerzahl, nachträgliche Korrekturen eines Ergebnisses mit Folgespielen, Abmeldung mitten im Turnier, gleichzeitige Ergebnismeldung. Diese Regeln gehören als reine Funktionen nach `src/domain/` und brauchen gründliche Tests. Planung mit Opus.
- **Abhängigkeiten:** Zeitplan (1) für Startzeiten; optional ein Chatraum je Turnier (vorhandene Raumfreigaben) und eine Ablage (16).

### 3 · Essensbestellung der Küche

- **Was:** Die Küche legt eine Bestellrunde an („Pizza, Bestellschluss 19:00“) mit Speisekarte (Artikel, Varianten, Preis). Teilnehmer bestellen bis zum Bestellschluss und ändern ihre Bestellung bis dahin. Die Küche sieht Summen je Artikel für den Lieferdienst, eine Liste je Person zum Ausgeben, setzt „bezahlt“ und „abgeholt“ und meldet „Essen ist da“ per Glocke an alle Besteller.
- **Nutzen:** hoch. Die Pizzabestellung ist der Anwendungsfall aus der Vision; heute läuft sie über eine Ankündigung plus Zettel und Zuruf, mit Fehlern bei Summen und Bezahlung.
- **Aufwand:** L. Bestellrunde, Artikel, Bestellpositionen, Zustände, Recht „Küche“ (globale Aktion), Ansicht für Teilnehmer und für die Küche, Benachrichtigung bei Ausgabe, Druckansicht der Summen.
- **Risiko:** mittel. Bezahlung bleibt bewusst außerhalb (nur Markierung „bezahlt“, kein Geldfluss in der App). Bestellschluss serverseitig durchsetzen, auch bei gleichzeitigem Absenden; Preise je Bestellung festschreiben, damit eine spätere Preisänderung alte Bestellungen nicht ändert. Deaktivierte Konten bleiben als Besteller erhalten.
- **Abhängigkeiten:** Benachrichtigungen (v0.4) für „Essen ist da“; optional Zeitplan (1) für den Bestellschluss; Umfragen (11) für „Welche Sorte?“ sind nicht nötig.

### 4 · Seiten-Berechtigungen

- **Was:** Eine Seite ist standardmäßig für alle angemeldeten Konten lesbar. Admins (und wer die Seite bearbeiten darf) können sie auf bestimmte Gruppen beschränken, etwa „Orga-Checkliste“ oder „Router-Zugang“ nur für „Orga“. Eine beschränkte Seite erscheint in Navigation, „Alle Seiten“, „Wichtige Seiten“ der Startseite und Unterseitenmenüs nur bei Konten mit Leserecht; ihre Adresse antwortet sonst mit 404 wie ein fremder Chat.
- **Nutzen:** hoch. Die Orga braucht interne Notizen am selben Ort; heute ist jede Seite für alle sichtbar, interne Inhalte müssen in den Orga-Chatraum.
- **Aufwand:** M. Tabelle `page_read_grants` (Seite, Gruppe; Primärschlüssel aus beiden, Fremdschlüssel mit `ON DELETE CASCADE`) nach dem Muster der Raumfreigaben, eine Regel in `src/domain/` an genau einer Stelle, Filter in allen Abfragen, die Seiten liefern, ein Dialog „Leserechte“ im Seiteneditor bzw. der Verwaltung, Anzeige in der Rechteübersicht.
- **Risiko:** hoch (Sicherheit). Jede Stelle, die Titel oder Auszüge von Seiten ausgibt, muss filtern: Navigation, Unterseiten, Seitenliste, Startseite, Editor, Links in Chat und Ankündigungen. Festzulegen ist, ob eine Unterseite höchstens so offen sein darf wie ihre Elternseite (Vorschlag: Unterseiten erben die Beschränkung, sonst zeigt die Navigation ein Menü ohne lesbare Elternseite). Planung mit Opus, Integrationstests über den HTTP-Einstieg.
- **Abhängigkeiten:** keine; mit Bildern auf Seiten (5) abstimmen, damit ein Bild auf einer beschränkten Seite nicht über eine offene Kategorie für alle erreichbar ist.

### 5 · Bilder auf Seiten

- **Was:** Im Seiten- und Ankündigungseditor lässt sich ein Bild per Knopf, Drag-and-drop oder Einfügen hochladen; es landet in der Dateiablage und erscheint im Markdown als `![Beschreibung](/files/123)`. Die Seite zeigt es eingebettet, mit Pflichtfeld für den Alternativtext.
- **Nutzen:** hoch. Lageplan, Netzwerkskizze, Sitzplan als Bild, Speisekarte und Screenshots von Einstellungen erklären mehr als Text; heute gehen nur Links.
- **Aufwand:** M. Erweiterung des Markdown-Parsers um einen Bild-Block (nur Adressen `/files/<id>`, keine fremden Hosts), eine Auslieferung „inline“ für sichere Bildtypen (PNG, JPEG, GIF, WebP; kein SVG) neben dem vorhandenen Download, Upload aus dem Editor in eine festgelegte Kategorie (etwa „Seitenbilder“), Platzhalter „Bild nicht verfügbar“ ohne Leserecht.
- **Risiko:** mittel. Rechte: Wer die Seite lesen darf, aber nicht die Kategorie, sieht nur den Platzhalter; die Kategorie „Seitenbilder“ braucht daher eine Freigabe für alle, solange es keine Seiten-Berechtigungen gibt. Sicherheit: `Content-Type` aus der geprüften Dateiart statt aus dem Upload, `X-Content-Type-Options: nosniff`, kein SVG. Große Bilder: höchstens eine Größe ausliefern oder im Editor warnen.
- **Abhängigkeiten:** Dateiablage (v0.3); Seiten-Berechtigungen (4), wenn beide kommen, gemeinsam planen.

### 6 · Übersicht aller Ankündigungen

- **Was:** Eine Seite `/announcements` listet alle aktiven Ankündigungen, neueste zuerst, mit Auszug, Autor, Zeit und Kommentarzahl, nachladbar. Die Seitenleiste erhält den Eintrag „Ankündigungen“ (Megafon-Icon) nach „Dateien“, der Abschnitt der Startseite einen Geister-Link „Alle Ankündigungen“.
- **Nutzen:** mittel. Die Startseite zeigt nur die fünf neuesten; eine ältere ist heute nur über die Glocke oder eine gespeicherte Adresse erreichbar.
- **Aufwand:** S. Daten und Darstellung gibt es schon (Startseite, zurückgenommene Ankündigungen); neu sind Route, Liste und Navigationseintrag.
- **Risiko:** gering.
- **Abhängigkeiten:** keine; passt gut mit (7).

### 7 · Ankündigungen mit Ablaufzeit

- **Was:** Beim Verfassen optional „sichtbar bis“ (und später „veröffentlichen ab“). Nach Ablauf verhält sich die Ankündigung wie zurückgenommen: weg von Startseite, Übersicht und Glocke, für Berechtigte unter „Zurückgenommene“ mit dem Hinweis „abgelaufen“.
- **Nutzen:** mittel. „Pizza bis 19 Uhr“ steht heute auch um 23 Uhr noch oben, bis jemand sie zurücknimmt.
- **Aufwand:** S für die Ablaufzeit: eine nullbare Spalte mit `CHECK` gegen den Anlegezeitpunkt und ein Filter `expires_at > now()` an der Stelle, die heute „aktiv“ entscheidet. „Veröffentlichen ab“ ist M, weil die Benachrichtigung dann zu diesem Zeitpunkt entstehen muss (Zeitgeber im Server).
- **Risiko:** gering, wenn „aktiv“ an genau einer Stelle (Domäne und SQL) entschieden wird; sonst zeigt die Glocke eine Ankündigung, die die Startseite schon verbirgt.
- **Abhängigkeiten:** keine.

### 8 · Konten in Mengen anlegen und Zugangszettel *(eigene Ergänzung)*

- **Was:** Die Orga fügt vor der Veranstaltung eine Liste „Vorname Nachname“ (eine Zeile je Person oder CSV) ein; LANtern legt alle Konten mit Nickname und Standardpasswort an und zeigt eine Druckansicht mit einem Zettel je Teilnehmer (LAN-Name, Adresse von LANtern, Nickname, Passwort, optional Platznummer).
- **Nutzen:** hoch für die Orga. Heute legt der Admin 60 Konten einzeln über einen Dialog an und schreibt die Passwörter ab.
- **Aufwand:** S–M. Der Anwendungsfall „Konto anlegen“ existiert; neu sind Eingabe mit Vorschau (Nicknames vor dem Anlegen zeigen), eine Transaktion für alle Konten und eine Druckansicht mit `@media print`.
- **Risiko:** mittel. Die Passwörter dürfen wie heute nur einmal erscheinen und nicht im Klartext gespeichert werden: Die Druckansicht entsteht direkt aus der Antwort des Anlegens und ist danach nicht wieder abrufbar. Teilweise fehlerhafte Eingaben dürfen keine halbe Liste anlegen.
- **Abhängigkeiten:** keine; Platznummer (9) kann mit auf den Zettel.

### 9 · Sitzplan mit Platznummern

- **Was:** Stufe 1: Jedes Konto erhält eine optionale Platznummer (von Admins gepflegt), sichtbar in der Personensuche, im Gesprächskopf und in der Teilnehmerverwaltung. Stufe 2: Ein grafischer Plan mit Tischreihen, auf dem man Personen findet und die Orga Plätze zuweist.
- **Nutzen:** mittel. „Wo sitzt BWirth?“ und für die Orga „Platz 23 hat kein Netz“ zuordnen.
- **Aufwand:** S für die Platznummer (Spalte mit eindeutigem Wert je Installation, `UNIQUE` nur wenn gesetzt). M für den grafischen Plan (Editor für Reihen und Tische, Darstellung bei 390 px).
- **Risiko:** gering. Bei einem grafischen Plan ist die Bedienung auf dem Telefon der schwierige Teil.
- **Abhängigkeiten:** keine; Zugangszettel (8) und Hilfe-Anfragen (17) nutzen die Nummer.

### 10 · Online-Status

- **Was:** Ein Punkt am Avatar zeigt, ob ein Konto gerade eine Verbindung zu LANtern hat; die Personensuche kann nach „online“ sortieren.
- **Nutzen:** mittel. Man sieht, ob eine Direktnachricht gerade gelesen werden kann und wer noch da ist.
- **Aufwand:** S–M. Der Socket.IO-Server kennt die Verbindungen je Konto; nötig sind ein Zähler je Konto über alle Tabs und Geräte, Ereignisse bei 0 → 1 und 1 → 0 mit kurzer Verzögerung gegen Flackern beim Neuladen, und ein Startstand für neue Verbindungen. Keine Speicherung in PostgreSQL nötig.
- **Risiko:** mittel (Datenschutz, Last). Manche wollen nicht sichtbar sein: Eine Einstellung „Online-Status zeigen“ in „Mein Konto“ gehört dazu. „Zuletzt online“ bewusst weglassen. Bei 60 Konten ist die Last unkritisch, wenn Statuswechsel gebündelt verteilt werden.
- **Abhängigkeiten:** Socket.IO (v0.2).

### 11 · Umfragen

- **Was:** Eine Ankündigung kann eine Umfrage enthalten (Frage, zwei bis acht Antworten, eine oder mehrere wählbar, optional Ende). Teilnehmer stimmen ab und ändern ihre Stimme bis zum Ende; das Ergebnis erscheint als Balken, wahlweise erst nach eigener Stimme.
- **Nutzen:** mittel. „Welches Spiel als Nächstes?“, „Frühstück um 9 oder 10?“; heute per Chat-Zählerei.
- **Aufwand:** M. Umfrage, Antworten, Stimmen mit `UNIQUE (Umfrage, Konto[, Antwort])`, Darstellung in Ankündigung und Startseite, Live-Ergebnis.
- **Risiko:** gering. Festzulegen ist, ob Stimmen anonym sind (Vorschlag: anonym für alle, Admins sehen nur Summen).
- **Abhängigkeiten:** Ankündigungen; passt als Ergänzung zur Essensbestellung (3) oder zu Turnieren (2).

### 12 · Spieleserver-Liste mit Status

- **Was:** Eine Seite „Server“ listet die Spieleserver im LAN mit Spiel, Name, Adresse und Port, Betreiber und einem „Kopieren“-Knopf. Stufe 1 manuell gepflegt (Betreiber setzt „läuft“/„aus“). Stufe 2 fragt der Server den Status selbst ab (Name, Karte, Spieler) über die gängigen Protokolle, zuerst das Source-Query-Protokoll (A2S, deckt CS und viele Valve-Spiele ab) und Minecraft.
- **Nutzen:** mittel bis hoch. „Wie ist die IP vom CS-Server?“ wird auf jeder LAN dutzendfach im Chat gefragt.
- **Aufwand:** M für die gepflegte Liste mit Recht „Server eintragen“; L für Statusabfragen mehrerer Protokolle mit Abfragezyklus, Zwischenspeicher und steuerbarer Zeit in Tests.
- **Risiko:** mittel. UDP-Abfragen aus dem Container ins LAN (Netzwerkmodus von Compose prüfen), Protokollvielfalt, Zeitüberschreitungen dürfen die übrige App nicht bremsen. Keine Abfrage beliebiger Adressen durch Teilnehmer, damit LANtern nicht als Scanner dient: nur Admins oder Berechtigte tragen Adressen ein.
- **Abhängigkeiten:** derselbe Abfragezyklus wie TeamSpeak (13); beide gemeinsam planen.

### 13 · Wiederaufnahme von TeamSpeak

- **Was:** Wie im Produktplan unter „Zurückgestellt: TeamSpeak 3“: Adresse und Nutzerzahl auf der Startseite, Beitrittslink, Status über ServerQuery alle zehn Sekunden.
- **Nutzen:** mittel. Hängt davon ab, ob die Veranstaltung TS3 nutzt; Discord fällt im LAN ohne Internet aus, TS3 läuft lokal.
- **Aufwand:** M. ServerQuery-Client, Zugangsdaten verschlüsselt bzw. nur serverseitig, Abfragezyklus mit Zwischenspeicher, Kachel auf der Startseite, Einstellungen in der Verwaltung.
- **Risiko:** mittel. Abnahme nur mit echtem TS3-Server (kann Claude nicht selbst prüfen); ServerQuery sperrt bei zu vielen Anfragen (Flood-Schutz, Whitelist für die LANtern-Adresse dokumentieren).
- **Abhängigkeiten:** gleicher Zyklus wie (12); als Eintrag der Server-Liste statt als Sonderfall denkbar.

### 14 · Mehrfach-Uploads aus dem Chat

- **Was:** Dateien in ein Gespräch ziehen oder über eine Büroklammer wählen; sie werden hochgeladen und als Dateikarten gesendet.
- **Nutzen:** mittel. Screenshots und kleine Dateien teilen geht heute nur über die Dateiablage und „Im Chat teilen“.
- **Aufwand:** M, wenn die Dateien in eine Kategorie mit Uploadrecht gehen, die man im Dialog wählt (Upload-Panel und „Im Chat teilen“ vorhanden). L, wenn Anhänge an das Gespräch gebunden sein sollen und jeder Leser des Gesprächs sie laden darf.
- **Risiko:** mittel. Der heutige Grundsatz „Teilen gibt niemandem zusätzliche Rechte“ führt dazu, dass Leser ohne Kategorierecht nur „Keine Berechtigung“ sehen; das verwirrt im 1:1-Chat. An das Gespräch gebundene Anhänge bräuchten ein zweites Rechtemodell neben den Kategorien und klären, was beim Entfernen einer Nachricht mit der Datei passiert. Vorschlag: die kleine Variante mit Kategorieauswahl und deutlichem Hinweis, wer die Datei sehen kann.
- **Abhängigkeiten:** Dateiablage (v0.3), Download-Steuerung (0.6-03).

### 15 · Erwähnungen in Räumen *(eigene Ergänzung)*

- **Was:** `@Nickname` in einer Raumnachricht hebt die Erwähnung hervor und erzeugt beim Erwähnten einen Eintrag in der Glocke, sofern er den Raum lesen darf.
- **Nutzen:** mittel. Raumnachrichten benachrichtigen bewusst nicht; in „Allgemein“ geht eine gezielte Frage sonst unter.
- **Aufwand:** M. Erkennen beim Senden (Konto-ID speichern, damit Nickname-Wechsel nichts bricht), neuer Benachrichtigungstyp mit Bündelung je Raum, Vorschlagsliste beim Tippen.
- **Risiko:** gering; Missbrauch durch Massenerwähnungen über das vorhandene Sendelimit begrenzt.
- **Abhängigkeiten:** Benachrichtigungen (v0.4).

### 16 · Ablagen je Turnier

- **Was:** Zu jedem Turnier eine Kategorie für Configs, Maps oder Demos.
- **Nutzen:** gering als eigenes Feature: Kategorien mit Gruppenfreigaben gibt es schon, die Orga kann je Turnier eine anlegen.
- **Aufwand:** S als Verknüpfung „Kategorie zum Turnier“ in der Turnieransicht.
- **Risiko:** gering.
- **Abhängigkeiten:** Turniere (2). Vorschlag: als Unterpunkt von (2) aufnehmen, nicht eigenständig.

### 17 · Hilfe-Anfragen an die Orga *(eigene Ergänzung)*

- **Was:** „Hilfe holen“ mit Kategorie (Netzwerk, Strom, Sonstiges), Platz und Text; die Orga sieht offene Anfragen, übernimmt sie und schließt sie.
- **Nutzen:** mittel. Bei Netzwerkproblemen hilft es nur, wenn der Teilnehmer LANtern noch erreicht. Ein Chatraum „Hilfe“ mit Schreibrecht für alle deckt das meiste ohne Code ab.
- **Aufwand:** M.
- **Risiko:** gering.
- **Abhängigkeiten:** Platznummer (9). Vorschlag: zunächst als Chatraum lösen und nur bei Bedarf bauen.

### 18 · Fundbüro

- **Was:** Fundstücke mit Foto und Beschreibung melden, Besitzer meldet sich.
- **Nutzen:** gering. Auf einer LAN mit 60 Personen eine Handvoll Fälle, die eine Ankündigung, ein Chatraum oder eine Seite mit Bild (5) abdecken.
- **Aufwand:** S.
- **Risiko:** gering.
- **Abhängigkeiten:** Bilder auf Seiten (5) oder Uploads aus dem Chat (14).
- **Empfehlung:** nicht als Feature umsetzen; einen Raum „Fundbüro“ anlegen.

## Empfehlung: die fünf wertvollsten

1. **Zeitplan/Programm (1).** Hoher Nutzen bei mittlerem Aufwand und geringem Risiko; jeder Teilnehmer braucht es mehrmals am Tag, und es ist die Grundlage für Turnierzeiten auf der Startseite.
2. **Turnierplan und Brackets (2), in zwei Stufen.** Der größte Mehrwert für das Kernprogramm einer LAN, offline sonst kaum zu haben. Wegen Umfang und Regeln als eigene Version mit Planung durch Opus; Stufe (a) zuerst.
3. **Essensbestellung der Küche (3).** Der Anwendungsfall aus der Vision, mit klarer Entlastung für die Küche und weniger Fehlern bei Summen und Ausgabe.
4. **Seiten-Berechtigungen (4).** Schließt eine Lücke im Rechtemodell (interne Orga-Inhalte) mit dem vorhandenen Muster der Raumfreigaben; sicherheitskritisch, daher bewusst früh und sorgfältig.
5. **Bilder auf Seiten (5).** Macht die Infoseiten (Netzwerk, Lageplan, Speisekarte) deutlich verständlicher und nutzt die vorhandene Dateiablage; mit (4) zusammen planen.

**Kleine Ergänzungen, die sich lohnen** (je S, passen in eine der Versionen): Übersicht aller Ankündigungen (6), Ablaufzeit (7), Konten in Mengen anlegen mit Zugangszetteln (8) und die Platznummer als Kontofeld (9, Stufe 1). Vor allem (8) spart der Orga vor jeder Veranstaltung viel Handarbeit.

**Nicht empfohlen:** Fundbüro (18) und Hilfe-Anfragen (17) als eigene Features; beides lösen Chaträume. Ablagen je Turnier (16) gehen in (2) auf.

## Vorschlag für die Versionen

| Version | Inhalt | Modell |
| --- | --- | --- |
| v0.7 · Programm und Inhalte | Zeitplan/Programm (1) mit „Jetzt und gleich“ auf der Startseite; Seiten-Berechtigungen (4); Bilder auf Seiten (5); Übersicht aller Ankündigungen (6) mit Navigationseintrag; Ablaufzeit (7); Konten in Mengen anlegen (8); Platznummer (9, Stufe 1) | (4) und (5) Plan mit Opus, übrige Sonnet |
| v0.8 · Turniere und Server | Turniere Stufe (a) mit Startzeiten aus (1) und Turnierzeiten auf der Startseite; danach Stufe (b); Spieleserver-Liste (12) gepflegt, Statusabfrage mit TeamSpeak (13) im selben Abfragezyklus | Plan mit Opus |
| v0.9 · Küche und Mitmachen | Essensbestellung (3); Umfragen (11); Online-Status (10); Erwähnungen (15) | (3) Plan mit Opus, übrige Sonnet |
| später | Grafischer Sitzplan (9, Stufe 2), Uploads aus dem Chat (14) | offen |

Reihenfolge und Zuschnitt entscheidet der Nutzer. v0.7 verlangt keine LAN-Abnahme mit zweitem Rechner außer der üblichen; v0.8 braucht für (13) einen echten TS3-Server und für (12) erreichbare Spieleserver im LAN.
