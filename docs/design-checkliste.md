# Design-Checkliste

Kurzfassung von [`docs/design-system.md`](design-system.md) für Reviews und neue Oberflächen. Bei Zweifel oder für genaue Werte den genannten Abschnitt dort gezielt nachschlagen (`grep -n "^### <Abschnitt>" docs/design-system.md`, dann nur diesen Bereich lesen), nicht die ganze Datei. Bei Widerspruch gilt `design-system.md`.

Skins: Catppuccin Mocha (Standard, weich und flach), CS 1.6 (eckig, 3D-Kanten, Pixelschrift nur in Überschriften und Marke, keine Animation), MMO (dunkler Stein, goldene Kanten, Serifenüberschriften, roter Primärknopf), RTS (Schiefer, eckige Eisenkanten, goldene Versalüberschriften). Alle nutzen dieselben Bausteine; Unterschiede nur über Tokens.

## Rahmen (→ Grundsätze, Seitenleiste, Inhaltsfläche)

- Seitenleiste auf `--surface-ground`, Inhalt als abgesetzte Fläche daneben; keine Kopf- oder Fußzeile in App-Ansichten.
- Ansichtskopf über `ViewHeader`: Brotkrumen nur bei übergeordnetem Ort, Seitentitel `--font-size-page-title`, rechts höchstens eine primäre und davor eine sekundäre Aktion.
- Lese- und Formularansichten begrenzt auf `--width-prose`, Text höchstens etwa 75 Zeichen je Zeile; Spaltenansichten (Chat, Dateien, Gruppen) füllen die Fläche und scrollen je Spalte.
- App-interne Links über `AppLink`/`ButtonLink`/`IconLink` (kein Neuladen).

## Tokens (→ Skalen, Skin-Tokens)

- Abstände und kleine Maße nur aus `--space-*` (4-px-Raster); Schriftgrößen nur `--text-*` bzw. die `--font-size-*`-Rollen; Radien `--radius-*`; Breiten `--width-*`; Media Queries nur `800px`/`801px` bzw. `520px`.
- Flächen statt verschachtelter Rahmen; Trennlinie `--line-subtle` nur zwischen Spalten oder Listenzeilen.
- Akzent nur für die eine Hauptaktion, Auswahl, Zähler und eigene Chatnachrichten; sonst Textfarben.
- Überschriften über `--font-heading`, `--weight-heading`, `--heading-color`, `--heading-shadow`.
- Keine festen Farb- oder Pixelwerte außerhalb der Tokens.

## Bausteine (→ Muster)

- Vorhandene Bausteine statt Nachbauten: `Button` (primär, sekundär, Geist, Gefahr), `IconButton`, `SearchField`, `Select`, `Switch`, Segment-Auswahl, `Chips`/`GroupChip`/`GroupTag`, Badge, Statuspunkt, Avatar, `PersonLink`, Zeilenmenü, Detailpanel, Tabs, Dropdown, `Card`, Dialog, Toast, leerer Zustand, Ladeplatzhalter, `ColorSwatches`.
- Gruppen immer als farbiger Chip mit Namen; Personen immer als `PersonLink`; Zustände als Punkt plus Text.
- Verwaltungslisten: ganze Zeile klickbar, Auswahl in der Adresse, Detailpanel rechts (schmal als eigene Ansicht). Tabellen nur für vergleichbare Spalten; Zeilenaktionen im Zeilenmenü, „Löschen“ zuletzt in `--danger`.
- Formulare: Beschriftung über dem Feld, „(optional)“ statt Sternchen, eine primäre Aktion, Abbrechen als Geister-Knopf.
- Dialoge nur für Bestätigungen und kurze Eingaben; sichere Aktion zuerst, Gefahr-Aktion rechts, Objekt im Text benannt, „Endgültig löschen“ bei endgültigem Löschen.
- Karten nur für getrennte Formulare/Angaben, nie ineinander, nie um eine ganze Lese- oder Editoransicht.
- Kontrollkästchen und Optionsfelder nativ; Ein/Aus mit sofortiger Wirkung als `Switch`.

## Zustände (→ Zustände, Hover der Knöpfe)

- Hover über `--state-hover` (nie nur Textfarbe); primärer Knopf leuchtet auf, kein zusätzlicher Rahmen.
- Fokusring sichtbar bei `:focus-visible`, nie entfernt; in dichten Listen innen.
- Ausgewählt: `--state-selected`, halbfett, `aria-current`/`aria-selected`.
- Deaktiviert: `--text-disabled`, natives `disabled`, Grund per Tooltip oder Hilfetext.
- Fehler: Feldrand `--danger`, Meldung darunter mit Icon, `aria-invalid`/`aria-describedby`.
- Leere Zustände unterscheidbar: leer, kein Recht, Fehler, erledigt. Laden: Skelette erst nach 300 ms.

## 390 px (→ Seitenleiste, Listen mit Detailpanel, Tabellen, Dialoge)

- Kein horizontales Scrollen, nichts abgeschnitten oder überlappend.
- Seitenleiste hinter Menüknopf in schmaler Kopfleiste; Tabellen als Karten; Detailpanel als eigene Ansicht mit „Zurück“; Dialoge fast volle Breite.
- Touch-Ziele mindestens `--space-11`.

## Lesbarkeit (→ Kontrast)

- Text mindestens 4,5:1, Fokus und Feldränder 3:1; auf `--surface-strong` nur `--text-primary`.
- Lange Namen umbrechen oder kürzen sauber; Farbe trägt nie allein Bedeutung.
