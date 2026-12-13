# Leetnet-Designsystem „Klar“

Verbindliche Grundlage für jede neue Oberfläche ab v0.2.5. Es setzt Richtung B „Klar“ aus dem [Design-Canvas „LANtern v0.5 – Designrichtungen“](https://claude.ai/artifact/VkjZ5koq5zjtpv2vQnhE4E) um (Artboards „B „Klar“ · Chat“ und „B „Klar“ · Verwaltung“) und gilt für alle Skins. Das Verhalten steht im [Produktplan](../Leetnet-Produktplan.md) unter v0.2.5, die Schritte im [Arbeitsplan](../Leetnet-Arbeitsplan.md).

Die Tokens stehen in [`src/ui/skins/base/tokens.css`](../src/ui/skins/base/tokens.css) (für alle Skins gleich) und im Token-Block `[data-skin='<id>']` der Skin-Dateien [`catppuccin-mocha.css`](../src/ui/skins/catppuccin-mocha.css), [`cs16.css`](../src/ui/skins/cs16.css) und [`mmo.css`](../src/ui/skins/mmo.css). Die Tabellen dieses Dokuments sind die Quelle: Ein Unit-Test ([`skins.test.ts`](../tests/unit/skins.test.ts)) prüft, dass Namen und Werte in Dokument und Stylesheets übereinstimmen.

## Grundsätze

- **Seitenleiste und Inhaltsfläche.** Die Seitenleiste liegt auf der Grundfläche, der Inhalt daneben als abgesetzte Fläche über die volle restliche Breite. Es gibt keine Kopf- und keine Fußzeile in App-Ansichten.
- **Flächen statt Rahmen.** Gruppen entstehen durch Flächenebenen und Abstand, nicht durch verschachtelte Rahmen. Eine Trennlinie (`--line-subtle`) trennt höchstens Spalten oder Listenzeilen.
- **Ruhige Typografie.** Grundschrift 14 px, wenige Größen, Gewicht statt Größe für Betonung. Überschriften nutzen `--font-heading` (im CS-1.6-Skin die Pixelschrift, sonst nirgends) und damit immer auch `--heading-color` und `--heading-shadow`. Ein Skin färbt Überschriften nur über diese Tokens, nie über eine Liste von Klassen.
- **Akzent sparsam.** Der Akzent markiert die eine Hauptaktion einer Ansicht, Auswahl, Zähler und eigene Chatnachrichten. Alles andere bleibt in Textfarben.
- **Chips und Statuspunkte statt Text.** Gruppen erscheinen als Chips, Zustände (verbunden, aktiv, deaktiviert) als Punkt mit Farbe plus Text oder `aria-label`, denn Farbe allein trägt nie die Bedeutung.
- **Detailpanel statt Dialogkette.** Listen der Verwaltung öffnen die gewählte Zeile in einem Panel rechts. Dialoge bleiben für Bestätigungen und kurze Eingaben.
- **Alle Skins gleichwertig.** Bausteine sind dieselben, nur Tokens unterscheiden sich: Catppuccin Mocha weich und flach, CS 1.6 eckig mit 3D-Kanten, olivgrünen Flächen, gelbem Akzent und harten Wechseln ohne Animation, MMO dunkler Stein mit goldener Abschrägung, goldenen Serifenüberschriften und rotem Primärknopf, RTS kühler Schiefer mit eckigen Eisenkanten und Nieten, goldenen Versalüberschriften, königsblauem Primärknopf und kräftigen Teamfarben. Eine Skin-Datei darf außerhalb ihres Token-Blocks verzieren (nur mit `var(--…)`), aber weder Maße noch Anordnung der Bausteine ändern.

## Skalen für alle Skins

Diese Tokens stehen in `tokens.css` unter `:root`. Skins überschreiben sie nicht.

### Abstände und kleine Maße (4-px-Raster)

Der Index ist das Vielfache von 4 px. Dieselbe Skala gilt für Innen- und Außenabstände, Lücken, Versatz und kleine feste Maße (Icons, Avatare, Steuerhöhen). `--space-0-5` dient nur optischer Korrektur (etwa Badge-Innenabstand oben/unten), nicht als Layout-Abstand.

| Token | Wert | Typische Verwendung |
| --- | --- | --- |
| `--space-0-5` | `2px` | Optische Korrektur, Badge innen oben/unten |
| `--space-1` | `4px` | Abstand Icon–Zähler, Chip-Lücke |
| `--space-2` | `8px` | Lücke in Zeilen, Zeilen-Innenabstand, Abstand der Inhaltsfläche zum Fensterrand |
| `--space-3` | `12px` | Lücke Avatar–Text, Feld-Innenabstand waagerecht |
| `--space-4` | `16px` | Innenabstand von Listenköpfen und Spalten |
| `--space-5` | `20px` | Innenabstand von Gesprächs- und Detailbereichen |
| `--space-6` | `24px` | Abstand zwischen Abschnitten |
| `--space-7` | `28px` | Seitenränder der Inhaltsfläche waagerecht, Avatar klein |
| `--space-8` | `32px` | Steuerhöhe klein (Filter, Icon-Knopf) |
| `--space-9` | `36px` | Steuerhöhe Standard, Avatar in Listen |
| `--space-10` | `40px` | Steuerhöhe groß (Senden) |
| `--space-11` | `44px` | Mindestgröße für Touch-Ziele unter `--breakpoint-narrow` |
| `--space-12` | `48px` | Großer Abschnittsabstand, Icon in leeren Zuständen |
| `--space-14` | `56px` | Avatar im Detailpanel |
| `--space-16` | `64px` | Abstand vor leeren Zuständen |
| `--space-24` | `96px` | Großer Seitenabstand (Anmeldung) |

### Typografie

| Token | Wert | Verwendung |
| --- | --- | --- |
| `--text-xs` | `12px` | Meta, Zeitangaben, Abschnittsüberschriften der Seitenleiste, Badges, Tabellenkopf |
| `--text-sm` | `13px` | Vorschautexte in Listen, Filter, Brotkrumen, Hilfetexte |
| `--text-md` | `14px` | Fließtext, Steuerelemente, Listenzeilen (Grundschrift) |
| `--text-lg` | `16px` | Gesprächstitel, Abschnittstitel in Panels |
| `--text-xl` | `18px` | Titel im Detailpanel und von Listenspalten |
| `--text-2xl` | `22px` | Seitentitel der Inhaltsfläche |
| `--text-3xl` | `28px` | Anmeldung, Titel großer leerer Zustände |
| `--leading-tight` | `1.25` | Überschriften, einzeilige Steuerelemente |
| `--leading-normal` | `1.5` | Fließtext, Nachrichten |
| `--weight-regular` | `400` | Fließtext |
| `--weight-medium` | `500` | Zähler neben Titeln, Segment-Auswahl |
| `--weight-semibold` | `600` | Namen in Listen, aktueller Navigationseintrag, Knöpfe |
| `--weight-bold` | `700` | Seitentitel, Initialen, Badges |

Überschriften setzen zusätzlich `--font-heading`, `--weight-heading`, `--heading-color` und `--heading-shadow` (Skin). Zahlen in Tabellen und Zählern nutzen `font-variant-numeric: tabular-nums`.

### Linien, Fokus, Icons, Breiten und Umbrüche

| Token | Wert | Verwendung |
| --- | --- | --- |
| `--print-ink` | `#000` | Schrift und Linien auf Papier |
| `--print-paper` | `#fff` | Papier |
| `--hairline` | `1px` | Trennlinien, Ränder ohne Skin-Kante, visuell versteckte Elemente |
| `--focus-ring-width` | `2px` | Breite des Fokusrings |
| `--focus-ring-offset` | `2px` | Abstand des Fokusrings |
| `--icon-sm` | `16px` | Icons in Knöpfen, Feldern, Listen |
| `--icon-md` | `20px` | Icons der Seitenleiste und freistehende Icon-Knöpfe |
| `--width-sidebar` | `240px` | Seitenleiste |
| `--width-list` | `320px` | Listenspalte (Chats, Kategorien, Gruppen) |
| `--width-detail-panel` | `360px` | Detailpanel rechts |
| `--width-match` | `240px` | Spalte einer Runde im Turnierbaum |
| `--width-dialog-sm` | `440px` | Bestätigungsdialog |
| `--width-dialog-md` | `560px` | Dialog mit Formular |
| `--width-prose` | `720px` | Lesebreite für Seiten, Ankündigungen und Formulare |
| `--width-editor` | `960px` | Editor für Seiten und Ankündigungen |
| `--breakpoint-compact` | `520px` | Telefon: eine Spalte, Dialoge über die volle Breite |
| `--breakpoint-narrow` | `800px` | Seitenleiste hinter Menüknopf, Tabellen als Karten, Detailpanel als eigene Ansicht |
| `--hover-brightness` | `1.25` | Aufleuchten des primären Knopfs bei Hover |

Media Queries können keine Custom Properties lesen. Sie verwenden deshalb die Zahlen der `--breakpoint-*`-Tokens direkt: `max-width: 800px` bzw. `min-width: 801px`. Die Stylesheet-Regel lässt in `@media` nur diese Werte zu.

## Skin-Tokens

Jeder Skin definiert alle folgenden Tokens in seinem Block `[data-skin='<id>']`. Ein neuer Skin ist eine weitere Spalte.

### Flächenebenen

Von unten nach oben: Grund → Inhalt → erhaben → kräftig. Eingelassen und Überlagerung stehen daneben.

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Verwendung |
| --- | --- | --- | --- | --- | --- |
| `--surface-ground` | `#11111b` | `#2f3529` | `#0b0a08` | `#0c0e11` | App-Hintergrund, Seitenleiste |
| `--surface-content` | `#1e1e2e` | `#4c5844` | `#1a1611` | `#1a1d22` | Inhaltsfläche neben der Seitenleiste |
| `--surface-raised` | `#313244` | `#4c5844` | `#241f18` | `#252a31` | Karten, fremde Chatblasen, Chips. In CS 1.6 durch `--edge-raised` abgesetzt |
| `--surface-strong` | `#45475a` | `#3e4637` | `#3a3126` | `#3a414b` | Chip auf erhabener Fläche, gedrückter Knopf |
| `--surface-sunken` | `#11111b` | `#3e4637` | `#0f0d0a` | `#101317` | Eingabefelder, Suchfelder, Fortschrittsspur |
| `--surface-overlay` | `#313244` | `#4c5844` | `#1f1a14` | `#20242a` | Menüs, Dialoge, Toasts |
| `--backdrop` | `rgb(17 17 27 / 0.7)` | `rgb(0 0 0 / 0.6)` | `rgb(0 0 0 / 0.7)` | `rgb(0 0 0 / 0.7)` | Abdunklung hinter Dialogen |

### Text und Akzent

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Verwendung |
| --- | --- | --- | --- | --- | --- |
| `--text-primary` | `#cdd6f4` | `#dedfd6` | `#f3ead7` | `#ecebe4` | Fließtext, Titel |
| `--text-secondary` | `#bac2de` | `#d0d4c9` | `#e2d6bc` | `#d4d6d8` | Navigationseinträge, Vorschautexte |
| `--text-muted` | `#a6adc8` | `#c8ccbf` | `#c2b396` | `#a9b0b8` | Meta, Zeitangaben, Abschnittsköpfe, Platzhalter |
| `--text-disabled` | `#7f849c` | `#aeb4a7` | `#7d7262` | `#6b727b` | Deaktivierte Steuerelemente (vom Kontrastgebot ausgenommen) |
| `--accent` | `#cba6f7` | `#e9c987` | `#f2c94c` | `#fcd312` | Hauptaktion, Zähler, Auswahlmarke |
| `--on-accent` | `#11111b` | `#292c21` | `#1a1206` | `#14110a` | Text auf `--accent` |
| `--accent-subtle` | `rgb(203 166 247 / 0.14)` | `#292c21` | `#3a2e12` | `#3a3210` | Admin-Chip, Icon-Kachel des gewählten Raums (eigene Chatnachrichten: `--chat-own-background`) |
| `--link` | `#89b4fa` | `#e8de8a` | `#8cc4ff` | `#7fb2ff` | Links im Fließtext (immer unterstrichen) |
| `--focus` | `#b4befe` | `#e9c987` | `#ffe28a` | `#ffe066` | Fokusring |

### Status

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Verwendung |
| --- | --- | --- | --- | --- | --- |
| `--success` | `#a6e3a1` | `#b8d68a` | `#7ddf64` | `#5fd35a` | Verbunden, aktiv, gespeichert |
| `--success-subtle` | `rgb(166 227 161 / 0.14)` | `#292c21` | `#16280f` | `#10270f` | Hintergrund von Erfolgsmeldung und -Badge |
| `--warning` | `#f9e2af` | `#f0d890` | `#ffb057` | `#ffa53a` | Hinweis, Verbindung unterbrochen |
| `--warning-subtle` | `rgb(249 226 175 / 0.14)` | `#292c21` | `#2e1f0a` | `#2e1d08` | Hintergrund von Hinweis und -Badge |
| `--danger` | `#f38ba8` | `#ffc4b3` | `#ff8a7a` | `#ff7b6e` | Fehler, Gefahr-Knopf, ungültiges Feld |
| `--danger-subtle` | `rgb(243 139 168 / 0.14)` | `#292c21` | `#33120e` | `#33100e` | Hintergrund von Fehlermeldung und -Badge |

### Linien und Zustände

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Verwendung |
| --- | --- | --- | --- | --- | --- |
| `--line-subtle` | `rgb(205 214 244 / 0.08)` | `#292c21` | `rgb(212 172 82 / 0.22)` | `rgb(150 160 175 / 0.22)` | Trennlinien zwischen Spalten und Listenzeilen |
| `--line-input` | `#7f849c` | `#aeb4a7` | `#8f783f` | `#7c8794` | Einfarbiger Rand von Feldern, Schaltern, Kontrollkästchen (mind. 3:1) |
| `--state-hover` | `rgb(205 214 244 / 0.06)` | `rgb(222 223 214 / 0.06)` | `rgb(242 201 76 / 0.09)` | `rgb(127 178 255 / 0.1)` | Überlagerung bei Hover auf Zeilen und Geister-Knöpfen |
| `--state-selected` | `#313244` | `#3e4637` | `#2e2619` | `#2c3440` | Gewählte Zeile, aktueller Navigationseintrag |
| `--selection` | `rgb(203 166 247 / 0.35)` | `rgb(233 201 135 / 0.35)` | `rgb(242 201 76 / 0.35)` | `rgb(60 100 230 / 0.5)` | Textmarkierung |

### Avatare

Initialen-Avatare wählen ihre Farbe stabil aus der Konto-ID (`id mod 4`).

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Verwendung |
| --- | --- | --- | --- | --- | --- |
| `--avatar-1` | `#fab387` | `#6b5c3a` | `#7a3b1d` | `#b0211c` | Avatarfarbe 1 |
| `--avatar-2` | `#cba6f7` | `#5e6b47` | `#4a2f6b` | `#1f45c4` | Avatarfarbe 2 |
| `--avatar-3` | `#a6e3a1` | `#475a66` | `#2f5a2a` | `#137a66` | Avatarfarbe 3 |
| `--avatar-4` | `#89b4fa` | `#664652` | `#1f4a73` | `#5b2a8f` | Avatarfarbe 4 |
| `--avatar-text` | `#11111b` | `#f0f0e6` | `#f3ead7` | `#ffffff` | Initialen auf allen Avatarfarben |

### Gruppenfarben

Jede Gruppe hat eine Farbe aus der festen Palette in `src/domain/group-colors.ts`. Jeder Skin bildet jede Farbe auf Fläche, Text und Rand des Gruppen-Chips ab: Catppuccin Mocha als gedämpfte Tönung der Palette, CS 1.6 oliv gedämpft, MMO als dunkle Edelsteintöne, RTS in kräftigen Teamfarben.

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Verwendung |
| --- | --- | --- | --- | --- | --- |
| `--group-neutral-background` | `#45475a` | `#5a6a50` | `#3a342b` | `#3b4452` | Neutral: Fläche |
| `--group-neutral-text` | `#cdd6f4` | `#f0f0e6` | `#f3ead7` | `#ffffff` | Neutral: Text |
| `--group-neutral-edge` | `#585b70` | `#8c9a7c` | `#8a7a56` | `#8b96a8` | Neutral: Rand |
| `--group-red-background` | `#53303f` | `#6e3128` | `#5c1512` | `#a31a15` | Rot: Fläche |
| `--group-red-text` | `#f5b3c4` | `#ffe3dc` | `#ffd9c9` | `#ffffff` | Rot: Text |
| `--group-red-edge` | `#a45e74` | `#b0675a` | `#b8553f` | `#e8605a` | Rot: Rand |
| `--group-orange-background` | `#533a2f` | `#74461a` | `#5e3008` | `#9a4a00` | Orange: Fläche |
| `--group-orange-text` | `#fcc7a6` | `#ffe9cc` | `#ffd9a8` | `#ffffff` | Orange: Text |
| `--group-orange-edge` | `#a9765a` | `#b9824a` | `#c07f30` | `#f29a3c` | Orange: Rand |
| `--group-yellow-background` | `#4c4433` | `#645a14` | `#4d3d05` | `#fcd312` | Gelb: Fläche |
| `--group-yellow-text` | `#f9e2af` | `#fff3b0` | `#ffe58a` | `#17130a` | Gelb: Text |
| `--group-yellow-edge` | `#9d8c5e` | `#ab9d46` | `#b59a2c` | `#fff08a` | Gelb: Rand |
| `--group-green-background` | `#31473a` | `#2f5a22` | `#143f17` | `#11651f` | Grün: Fläche |
| `--group-green-text` | `#bdeab9` | `#dcf5cc` | `#c4f0b4` | `#ffffff` | Grün: Text |
| `--group-green-edge` | `#66946a` | `#6c9a56` | `#4f9a45` | `#4cc261` | Grün: Rand |
| `--group-teal-background` | `#264648` | `#1f5750` | `#0b3f3c` | `#0c6455` | Türkis: Fläche |
| `--group-teal-text` | `#a8e8dd` | `#d0f2ea` | `#b2efe4` | `#ffffff` | Türkis: Text |
| `--group-teal-edge` | `#559590` | `#57958a` | `#37958a` | `#35c0a8` | Türkis: Rand |
| `--group-blue-background` | `#2c3a5c` | `#2c4a66` | `#132f5c` | `#1f45c4` | Blau: Fläche |
| `--group-blue-text` | `#b5cefb` | `#dbeaf8` | `#c3dcff` | `#ffffff` | Blau: Text |
| `--group-blue-edge` | `#5b7ab5` | `#6288ac` | `#4676bd` | `#6d90ff` | Blau: Rand |
| `--group-purple-background` | `#413357` | `#4c3a64` | `#351a55` | `#5b2a8f` | Lila: Fläche |
| `--group-purple-text` | `#dcc2fa` | `#ebe0f8` | `#e4cdff` | `#ffffff` | Lila: Text |
| `--group-purple-edge` | `#8566ae` | `#8a72a8` | `#8456b8` | `#a972e0` | Lila: Rand |
| `--group-pink-background` | `#523352` | `#6a3456` | `#551439` | `#9c1f68` | Pink: Fläche |
| `--group-pink-text` | `#f7ceea` | `#fbe0f0` | `#ffcde8` | `#ffffff` | Pink: Text |
| `--group-pink-edge` | `#a46a95` | `#a96a90` | `#b4528a` | `#ec6cb4` | Pink: Rand |

### Form: Kanten, Radien, Schatten

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Verwendung |
| --- | --- | --- | --- | --- | --- |
| `--border-width` | `1px` | `1px` | `2px` | `2px` | Breite aller Skin-Kanten |
| `--edge-raised` | `#585b70` | `#8c9284 #292c21 #292c21 #8c9284` | `#c9a14a #5c4317 #5c4317 #c9a14a` | `#8a939e #2b3036 #2b3036 #8a939e` | Randfarben erhabener Flächen (vier Werte möglich) |
| `--edge-sunken` | `#7f849c` | `#292c21 #8c9284 #8c9284 #292c21` | `#4a3814 #a8884a #a8884a #4a3814` | `#4d5662 #7c8794 #7c8794 #4d5662` | Randfarben eingelassener Flächen und Felder |
| `--radius-sm` | `6px` | `0` | `2px` | `0` | Kleine Knöpfe in Zeilen, Kopierknopf |
| `--radius-md` | `8px` | `0` | `3px` | `0` | Steuerelemente, Navigationseinträge, Listenzeilen |
| `--radius-lg` | `12px` | `0` | `4px` | `0` | Inhaltsfläche, Panels, Dialoge, Chatblasen |
| `--radius-full` | `999px` | `0` | `999px` | `999px` | Chips, Badges, Avatare, Statuspunkte |
| `--shadow-raised` | `0 4px 16px rgb(0 0 0 / 0.25)` | `none` | `0 6px 20px rgb(0 0 0 / 0.55)` | `0 4px 12px rgb(0 0 0 / 0.6)` | Inhaltsfläche |
| `--shadow-overlay` | `0 18px 48px rgb(17 17 27 / 0.65)` | `none` | `0 18px 48px rgb(0 0 0 / 0.75)` | `0 14px 36px rgb(0 0 0 / 0.8)` | Menüs, Dialoge, Toasts |

### Schrift, Icons, Bewegung

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Verwendung |
| --- | --- | --- | --- | --- | --- |
| `--font-body` | `'Inter', system-ui, sans-serif` | `'Inter', system-ui, sans-serif` | `'Inter', system-ui, sans-serif` | `'Inter', system-ui, sans-serif` | Fließtext und Steuerelemente |
| `--font-heading` | `'Inter', system-ui, sans-serif` | `'Arial Pixel', 'Pixelify Sans', sans-serif` | `'Marcellus', 'Inter', Georgia, serif` | `'Cinzel', 'Inter', Georgia, serif` | Überschriften, Marke, Panel-Titel |
| `--weight-heading` | `600` | `normal` | `normal` | `700` | Gewicht der Überschriften |
| `--heading-color` | `currentColor` | `currentColor` | `var(--accent)` | `var(--accent)` | Farbe aller Überschriften. Die Basis-Stylesheets setzen sie überall, wo sie `--font-heading` verwenden |
| `--heading-shadow` | `none` | `none` | `var(--hairline) var(--hairline) 0 var(--surface-ground)` | `var(--hairline) var(--hairline) 0 var(--surface-ground)` | Ihr Textschatten |
| `--font-size-brand` | `var(--text-md)` | `var(--text-xl)` | `var(--text-lg)` | `var(--text-md)` | LAN-Name neben der Marke. Die Pixelschrift wirkt bei gleicher Größe kleiner und steht deshalb zwei Stufen höher |
| `--font-size-dialog-title` | `var(--text-lg)` | `var(--text-2xl)` | `var(--text-xl)` | `var(--text-lg)` | Dialogtitel, aus demselben Grund |
| `--font-size-column-title` | `var(--text-xl)` | `var(--text-3xl)` | `var(--text-2xl)` | `var(--text-xl)` | Titel einer Listenspalte („Chats“, „Neuer Chat“), eines Detailpanels und einer gewählten Gruppe, aus demselben Grund |
| `--font-size-conversation-title` | `var(--text-lg)` | `var(--text-2xl)` | `var(--text-xl)` | `var(--text-lg)` | Gesprächstitel, aus demselben Grund |
| `--font-size-page-title` | `var(--text-2xl)` | `var(--text-3xl)` | `var(--text-3xl)` | `var(--text-2xl)` | Seitentitel im Kopf einer Ansicht, aus demselben Grund |
| `--font-size-section-title` | `var(--text-lg)` | `var(--text-2xl)` | `var(--text-xl)` | `var(--text-lg)` | Abschnittstitel unter dem Seitentitel, aus demselben Grund |
| `--icon-stroke` | `2` | `2.5` | `2` | `2.25` | Strichstärke der Lucide-Icons |
| `--duration-fast` | `120ms` | `0ms` | `120ms` | `80ms` | Hover, Fokus, Farbwechsel |
| `--duration-normal` | `200ms` | `0ms` | `200ms` | `140ms` | Aufklappen, Panel, Toast |
| `--easing-standard` | `cubic-bezier(0.2, 0, 0, 1)` | `linear` | `cubic-bezier(0.2, 0, 0, 1)` | `cubic-bezier(0.2, 0, 0, 1)` | Alle Übergänge |
| `--scrollbar-color` | `#6c7086 #181825` | `auto` | `#8f783f #0f0d0a` | `#1f45c4 #101317` | Bildlaufleisten |
| `--scrollbar-width` | `thin` | `auto` | `thin` | `auto` | Bildlaufleisten |
| `--control-accent` | `#cba6f7` | `auto` | `auto` | `auto` | `accent-color` von Kontrollkästchen und Optionsfeldern |
| `--control-appearance` | `auto` | `none` | `none` | `none` | `appearance` dieser Elemente: Browserdarstellung oder aus Tokens gezeichnet |
| `--control-size` | `auto` | `var(--space-4)` | `var(--space-4)` | `var(--space-4)` | Ihre Kantenlänge |
| `--control-background` | `transparent` | `#292c21` | `#0f0d0a` | `#05070a` | Fläche des gezeichneten Knopfs |
| `--control-label-checked` | `currentColor` | `var(--accent)` | `var(--accent)` | `var(--accent)` | Beschriftung eines gewählten Elements |

Bei `prefers-reduced-motion: reduce` setzt `tokens.css` beide Dauern in jedem Skin auf `0ms`, auch in Skin-Vorschauen. Bewegung zeigt nur Zustandswechsel (Aufklappen, Erscheinen), nie Dekoration.

### Knöpfe

Nur der primäre Knopf hat eigene Tokens, alle anderen Knöpfe nutzen die Rollen oben (Ausnahme RTS, siehe „Karten“).

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Verwendung |
| --- | --- | --- | --- | --- | --- |
| `--button-primary-background` | `var(--accent)` | `var(--accent)` | `#75150f` | `#1b2f9e` | Fläche des primären Knopfs |
| `--button-primary-text` | `var(--on-accent)` | `var(--on-accent)` | `#ffd75e` | `#ffd84a` | Seine Beschriftung (mind. 4,5:1) |
| `--button-primary-edge` | `var(--accent)` | `var(--accent)` | `#e0bb62 #6e5020 #6e5020 #e0bb62` | `#6f8cff #0b1650 #0b1650 #6f8cff` | Seine Kante (vier Werte möglich) |

### Feature-Tokens

Ein Feature erhält eigene Skin-Tokens nur, wenn seine Form in den Skins grundsätzlich verschieden ist und die Rollen oben nicht reichen. Sie sind im Produktplan beim Feature festgelegt.

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Verwendung |
| --- | --- | --- | --- | --- | --- |
| `--chat-own-background` | `rgb(203 166 247 / 0.2)` | `#292c21` | `#3d1612` | `#14224f` | Eigene Chatnachricht |
| `--chat-own-text` | `#cdd6f4` | `#dedfd6` | `#f3ead7` | `#ecebe4` | Text eigener Chatnachrichten |
| `--chat-own-edge` | `transparent` | `#292c21 #8c9284 #8c9284 #292c21` | `#a8884a #5c4317 #5c4317 #a8884a` | `#6f8cff #0b1650 #0b1650 #6f8cff` | Kante eigener Chatnachrichten |
| `--files-progress-track` | `#181825` | `#3e4637` | `#0f0d0a` | `#05070a` | Spur des Upload-Fortschritts |
| `--files-progress-fill` | `#cba6f7` | `repeating-linear-gradient(90deg, #e9c987 0 10px, transparent 10px 13px)` | `linear-gradient(180deg, #ffe28a, #b8860b)` | `linear-gradient(180deg, #7fb2ff, #1b2f9e)` | Füllung des Upload-Fortschritts |
| `--files-progress-radius` | `999px` | `0` | `2px` | `0` | Ecken des Fortschrittsbalkens |
| `--files-drop-background` | `rgb(203 166 247 / 0.12)` | `#292c21` | `#2a2210` | `#14224f` | Ablagefläche beim Ziehen |
| `--files-drop-edge` | `#cba6f7` | `#e9c987` | `#f2c94c` | `#fcd312` | Gestrichelte Kante der Ablagefläche |

### Kontrast

Text braucht mindestens 4,5:1, Fokusring und einfarbige Feldränder 3:1. Der Unit-Test prüft diese Paare für jeden Skin:

- `--text-primary`, `--text-secondary`, `--text-muted`, `--accent`, `--link`, `--success`, `--warning` und `--danger` auf `--surface-ground`, `--surface-content`, `--surface-raised`, `--surface-sunken` und `--surface-overlay`,
- `--text-primary` auf `--surface-strong` und `--state-selected`, `--heading-color` (sofern nicht `currentColor`) auf allen diesen Flächen, `--on-accent` auf `--accent`, `--button-primary-text` auf `--button-primary-background`, `--avatar-text` auf jeder Avatarfarbe, `--group-<Farbe>-text` auf `--group-<Farbe>-background`,
- `--focus` auf allen Flächen, `--line-input` auf `--surface-content`, `--surface-raised`, `--surface-sunken` und `--surface-overlay`.

Auf `--surface-strong` steht nur `--text-primary`, gedämpfter Text nicht. Halbtransparente Tokens (`*-subtle`, `--state-hover`) tragen keinen Text eigener Farbe außer ihrer Grundfarbe (etwa `--danger` auf `--danger-subtle`). Die 3D-Kanten von CS 1.6 sind vom 3:1-Gebot für Feldränder ausgenommen, denn dort grenzt die eingelassene Kante das Feld ab.

## Zustände

| Zustand | Darstellung |
| --- | --- |
| Hover | `--state-hover` über der Fläche, Übergang `--duration-fast`. Nie nur die Textfarbe ändern. Auf Touch-Geräten (`hover: none`) keine Hover-Effekte, die Information tragen. Knöpfe je Typ siehe „Hover der Knöpfe“. |
| Fokus | Ring `--focus-ring-width` in `--focus` mit `--focus-ring-offset`, nur bei `:focus-visible`. Nie entfernen, in dichten Listen innen (`outline-offset` negativ über `calc(-1 * var(--focus-ring-width))`). |
| Ausgewählt / aktuell | `--state-selected`, Text `--text-primary` in `--weight-semibold`, dazu `aria-current` bzw. `aria-selected`. |
| Gedrückt / an | Knöpfe: `--surface-strong` (CS 1.6: `--edge-sunken`). Schalter und Segmente: `--accent`-Füllung mit `--on-accent`, dazu `aria-pressed`/`aria-checked`. |
| Deaktiviert | `--text-disabled`, kein Hover, `cursor: not-allowed`, natives `disabled`. Deaktivierte Aktionen erklären per Tooltip oder Hilfetext, warum. |
| Fehler | Feld mit Rand `--danger`, darunter die Meldung in `--danger` mit Icon, verbunden über `aria-invalid` und `aria-describedby`. Formularweite Fehler als Meldung über den Aktionen. |
| Laden | Ladeplatzhalter (siehe unten), erst nach 300 ms sichtbar, damit schnelle Antworten nicht flackern. Knöpfe mit laufender Aktion bleiben gleich breit und zeigen „… “ im Text. |
| Kein Recht | Eigener leerer Zustand „Dafür fehlt dir das Recht.“ statt einer leeren Liste. |

### Hover der Knöpfe

Beim Überfahren ändert sich die Fläche, nie die Größe, und kein Knopf bekommt einen zusätzlichen Rahmen oder Ring. Gilt gleich für Knöpfe, Icon-Knöpfe und Links als Knopf (`Button`, `IconButton`, `ButtonLink`, `IconLink`).

| Typ | Hover |
| --- | --- |
| Primär | Der ganze Knopf leuchtet auf (`filter: brightness(var(--hover-brightness))`), Kante und Fassung bleiben. |
| Sekundär | `--state-hover` über der Fläche. Catppuccin Mocha hellt zusätzlich den vorhandenen Rand auf `--line-input` auf. In RTS leuchtet die Platte stattdessen in der Mitte. |
| Geist, Gefahr | `--state-hover` über der Fläche, ihr Rand bleibt, wie er ist (keiner bzw. `--danger`). |
| Deaktiviert | Keine Änderung. |

## Muster

### Seitenleiste

- Breite `--width-sidebar` auf `--surface-ground`, Innenabstand `--space-3` waagerecht, `--space-2` Lücke zwischen Gruppen.
- Oben die Marke (Kachel `--space-7` in `--accent` mit Initiale, `--radius-md`) mit LAN-Name (`--font-size-brand`, `--font-heading`, fett) und darunter „Das LAN-Portal“ (`--text-xs`, `--text-muted`). Rechts daneben steht für angemeldete Konten die Glocke (Geister-Icon-Knopf `--space-8` mit Zähler-Badge in `.sidebar-actions`). Sie öffnet das Benachrichtigungspanel als Überlagerung unter dem Kopf der Leiste. Einzelheiten im Produktplan unter „Benachrichtigungen im Einzelnen“.
- Hauptbereiche (Startseite, Chat, Dateien) mit Icon `--icon-md` und Text `--text-md` in `--text-secondary`, Zeile `--space-9` hoch, `--radius-md`. Ungelesene Zahl rechts in `--accent`, `--text-xs`, fett.
- Abschnittsköpfe („Seiten“, „Verwaltung“) in `--text-xs`, `--weight-semibold`, `--text-muted`, Abstand oben `--space-4`.
- Seiten mit Unterseiten haben einen Aufklappknopf (Chevron, `aria-expanded`), die Unterseiten erscheinen darunter um `--space-6` eingerückt. Die Seite selbst bleibt ein Link.
- Der Abschnitt „Verwaltung“ erscheint nur für Admins und enthält seine Unterpunkte direkt.
- Der aktuelle Eintrag hat `--state-selected`, `--text-primary`, `--weight-semibold` und `aria-current="page"`.
- Unten das Benutzerfeld: Avatar `--space-7`, Nickname fett, Name in `--text-muted`. Sie öffnet das Benutzermenü (Mein Konto, Abmelden) nach oben. Darunter die Zeile „Powered by Leetnet“ (`--text-xs`, `--text-muted`). Nur die Einträge darüber scrollen.
- Abgemeldet zeigt die Leiste „Startseite“ und „Anmeldung“. Schmal entfallen Menüknopf und Navigation, Marke und „Anmeldung“ bleiben in der Kopfleiste.
- Unter `--breakpoint-narrow` verschwindet die Leiste, eine schmale Kopfleiste mit Menüknopf, LAN-Name und Glocke blendet sie als Überlagerung von links ein (`--surface-ground`, `--shadow-overlay`, Escape und Klick außerhalb schließen, Fokus wandert hinein und zurück).

### Inhaltsfläche

- Liegt mit `--space-2` Abstand oben, rechts und unten neben der Seitenleiste, `--surface-content`, `--radius-lg`, `--shadow-raised` (CS 1.6: `--edge-raised`), volle restliche Breite und Höhe.
- Ansichten mit Spalten (Chat, Dateien, Gruppen) füllen die Fläche und scrollen je Spalte. Lese- und Formularansichten (Seite, Ankündigung, Listen, „Mein Konto“, Statusseiten) scrollen als Ganzes, begrenzen ihren Inhalt auf `--width-prose` und stehen mit Kopf und Aktion zentriert in der Fläche (`.view`). Text und Kommentare halten dabei höchstens 75 Zeichen je Zeile. Der Editor ist ebenfalls zentriert, aber bis `--width-editor` breit, innerhalb wie außerhalb der Verwaltung. Die übrigen Verwaltungsansichten bleiben linksbündig.
- Kopf einer Ansicht (`ViewHeader`): Brotkrumen (`--text-sm`, `--text-muted`, Trenner „/“) nur, wo es einen übergeordneten Ort gibt, darunter Seitentitel `--font-size-page-title` fett mit optionalem Zähler (`--text-md`, `--text-muted`) oder Badge und rechts höchstens eine primäre Aktion, davor höchstens eine sekundäre („Importieren“ vor „Teilnehmer anlegen“). Einzige Ausnahme ist die Ankündigung: Dort steht rechts ihre Werkzeugleiste mit zwei Icon-Knöpfen mit Tooltip („Bearbeiten“ sowie „Von der Startseite nehmen“ bzw. „Wieder veröffentlichen“), kein Menü „Aktionen“. Darunter ggf. Angaben zum Inhalt (Autor, Datum). Innenabstand der Ansicht `--space-5` senkrecht, `--space-7` waagerecht. Ein Editor hat nur diesen Kopf, keinen Kasten mit eigener Überschrift.
- Unter `--breakpoint-narrow` entfällt der Abstand zum Fensterrand und der Radius, die Fläche beginnt unter der schmalen Kopfleiste.
- Links zu Ansichten der App nutzen `AppLink` (auch über `ButtonLink` und `IconLink`) und wechseln ohne Neuladen, damit Uploads und Live-Verbindung bleiben. Downloads, Abmelden, Anmelden nach Sitzungsende und die Wege aus der Serverfehlerseite sind echte Seitenaufrufe. Eine Ansicht mit ungespeicherter Eingabe meldet sich mit `useLeaveGuard` und fragt selbst, bevor sie verlassen wird.

### Sitzungsende

- Endet die Sitzung bei offener Seite (abgelaufen, abgemeldet, Konto deaktiviert), steht unten rechts im Toast-Bereich eine Fehlermeldung mit dem Link „Anmelden“ (`SignedOutToast`). Sie lässt sich nicht schließen und gilt für jede Ansicht. Der Link ist ein echter Seitenaufruf und führt zur aktuellen Ansicht zurück. Die Verbindungszeile im Chat bleibt daneben bestehen. Solange die Meldung steht, hält die Inhaltsfläche unten `--space-24` frei, damit sie weder Eingaben noch das Seitenende verdeckt.

### Listen mit Detailpanel

- Zeilen: Höhe mindestens `--space-11`, Innenabstand `--space-2`/`--space-3`, Lücke `--space-3`. Avatar oder Icon-Kachel links, Name `--weight-semibold`, Nebenangaben `--text-muted`. Trennlinie `--line-subtle` oder `--radius-md` mit Hover `--state-hover`.
- Die ganze Zeile ist ein Link bzw. Knopf, die Auswahl steht in der Adresse (`?id=…`), damit Neuladen und Zurück funktionieren. Gewählte Zeile mit `--state-selected` und `aria-current="true"`.
- Filterleiste über der Liste: Suchfeld (`--space-8` hoch, `--surface-sunken`) und Filterknöpfe als Geister-Knöpfe mit Dropdown, beschriftet mit der Wahl („Status: Alle“).
- Das Detailpanel steht rechts mit `--width-detail-panel`, Trennlinie `--line-subtle` links, Innenabstand `--space-5`. Kopf: großer Avatar (`--space-14`), Titel `--font-size-column-title`, Status als Punkt plus Text, Schließen-Knopf rechts oben. Darunter Eigenschaften als Beschreibungsliste (Begriffe in `--text-muted` in einer schmalen ersten Spalte, Werte daneben), Gruppen als Chips, Aktionen gestapelt am unteren Ende, Gefahr-Aktion zuletzt.
- Unter `--breakpoint-narrow` öffnet die Auswahl das Panel als eigene Ansicht mit „Zurück“ an der Stelle der Liste.
- Beim Öffnen wandert der Fokus auf den Titel des Panels, beim Schließen zurück auf die Zeile. Ohne Auswahl nimmt die Liste die ganze Breite ein. Liste und Panel füllen die Inhaltsfläche und scrollen jeweils in sich.
- Mitgliedschaften im Panel sind Chips mit Entfernen-Knopf (nur wo erlaubt), dahinter ein Geister-Knopf mit Menü zum Ergänzen.

### Tabellen

- Nur für Daten mit mehreren vergleichbaren Spalten (Rechte-Matrix, Seitenliste). Kopf in `--text-xs`, `--weight-semibold`, `--text-muted`. Zeilen wie Listenzeilen mit `--line-subtle`.
- Aktionen einer Zeile liegen in einem Zeilenmenü (Icon-Knopf „Aktionen“ mit Dropdown), nicht als Knopfreihe. Jeder Eintrag hat ein Icon, „Löschen“ steht zuletzt in `--danger`.
- Unter `--breakpoint-narrow` wird jede Zeile zur Karte mit beschrifteten Werten, das Zeilenmenü bleibt erreichbar.

### Formulare

- Beschriftung über dem Feld (`--text-sm`, `--weight-semibold`), Hilfetext und Fehlermeldung darunter (`--text-sm`). Pflichtfelder sind die Regel, optionale tragen „(optional)“.
- Felder `--space-9` hoch, `--surface-sunken`, Rand `--line-input` bzw. `--edge-sunken`, `--radius-md`, Innenabstand `--space-3`.
- Das Suchfeld einer Listenspalte (Chats, Personen, Dateien) ist der Baustein `SearchField`: Lupe im Feld, `--space-8` hoch, die Beschriftung zugleich Platzhalter.
- Eine primäre Aktion pro Formular, rechts unten bzw. unter dem letzten Feld, Abbrechen als Geister-Knopf links daneben. Speicherergebnis erscheint als Meldung im Formular oder als Toast, nie nur als Farbwechsel.

### Kontrollkästchen und Optionsfelder

- Immer native `input type="checkbox"` bzw. `radio`. Das Aussehen kommt allein aus `shell.css` und den `--control-*`-Tokens, Features gestalten sie nicht selbst (höchstens ihre Größe). Semantik und Tastaturbedienung bleiben die des Browsers.
- Catppuccin Mocha zeigt die Elemente des Browsers in `--control-accent`.
- CS 1.6 zeichnet beide gleich, nach dem Vorbild der Radios im Spiel: kleiner runder, dunkel eingelassener Knopf (`--control-background`, Kante `--edge-sunken`), gewählt mit goldgelbem Punkt (`--accent`) in der Mitte. Dies ist die eine Ausnahme von den eckigen Formen des Skins.
- Eine sichtbare Beschriftung umschließt ihr Element (`label`) und ist gewählt in `--control-label-checked`. Steht das Element direkt im `label`, sind beide mittig ausgerichtet mit `--space-1` Abstand.
- Fokusring wie überall. Deaktiviert: ohne dunkle Fläche, Rand und Punkt in `--text-disabled`.
- MMO und RTS zeichnen sie aus denselben Tokens: Kontrollkästchen eckig mit goldenem Quadrat, Optionsfelder rund mit goldenem Punkt.
- Für Ein/Aus-Einstellungen, die sofort wirken, bleibt der Schalter (`Switch`) der Baustein.

### Gruppen

- Wo eine Gruppe genannt wird, ist sie der Baustein `GroupChip` (in einer `Chips`-Liste) bzw. `GroupTag` (allein, etwa im Tabellenkopf oder in einer Listenzeile) in ihrer Farbe. Die Farbe ist nie der einzige Träger der Information: Der Name steht immer dabei. In Auswahllisten und Menüs bleibt die Gruppe reiner Text.
- Die Farbe wählt man mit `ColorSwatches`: native Optionsfelder, je eines mit Farbmuster und Farbname. Beim Anlegen gilt die Wahl mit dem Speichern, im Gruppen-Detail sofort.

### Personennamen

- Wo eine Person genannt wird, ist ihr Name der Baustein `PersonLink` zum Profil. Ein Avatar daneben führt ebenfalls dorthin, ohne eigenen Tabstopp (`avatarOnly`).
- Der Name sieht aus wie der Text um ihn herum und wird bei Hover unterstrichen. Auf Geräten ohne Hover (`hover: none`) ist er dauerhaft dezent in `--line-input` unterstrichen.
- Unter `--breakpoint-narrow` reicht die Trefferfläche über den Text hinaus auf mindestens `--space-11` Höhe, ohne das Layout zu verschieben.

### Turniere im Programm

- Je Tag stehen die Turniere über dem Programm der Orga unter der Überschrift „Turniere“ als Kacheln nebeneinander, die umbrechen (schmal untereinander): `--surface-raised` mit `--edge-raised`, `--radius-md`. Eine Kachel nennt Titel mit Pokal-Icon, die Zeiten des Tages und den Ort. Die ganze Kachel öffnet das Turnier. Laufende Zeiten tragen „Läuft“, vergangene sind gedämpft.

### Karten

- Für getrennte Formulare und Angaben einer Ansicht („Mein Konto“, Anmeldung, Statusseiten), nicht als Rahmen um eine ganze Lese- oder Editoransicht und nie ineinander.
- Baustein `Card`: `--surface-raised` mit der Kante `--edge-raised`, `--radius-lg`, Innenabstand `--space-5`, Titel `--font-size-section-title` in `--font-heading`. CS 1.6 setzt vor den Titel sein quadratisches Zeichen in `--accent`. MMO rahmt Karten, Dialoge, Menüs, Toasts und Panels doppelt, setzt in die Ecken von Karten und Dialogen goldene Beschläge. RTS rahmt dieselben Flächen in Eisen mit dunkler Fuge, setzt Nieten in die Ecken von Karten und Dialogen und zeigt den aktuellen Navigationseintrag als blaue Platte mit Goldschrift. In RTS sind auch sekundäre Knöpfe solche Platten (Tokens des primären Knopfs) in dunkler Eisenfassung: Der primäre leuchtet in der Mitte, die anderen erst bei Hover. Geister-, Gefahr- und deaktivierte Knöpfe bleiben wie in den anderen Skins. Auswahlfelder sind dieselben Platten (ungültige behalten den roten Rand, deaktivierte bleiben Felder), Tabs kleine Platten, deren aktueller eingedrückt ist und einen goldenen Rand hat. MMO und RTS schreiben Überschriften über `--heading-color` in Gold mit dunklem Schatten. Ziffern in Überschriften kommen in MMO und RTS aus Inter, weil die „1“ von Marcellus und Cinzel wie ein „I“ aussieht.
- Meldungen in Karten tragen ihre Art mit dem Rand, ohne getönte Fläche (wie in Dialogen).

### Dialoge

- Für Bestätigungen und kurze Eingaben, nicht für Detailansichten. Breite `--width-dialog-sm` (Bestätigung) bzw. `--width-dialog-md` (Formular), `--surface-overlay`, `--radius-lg`, `--shadow-overlay`, Hintergrund `--backdrop`.
- Titel `--font-size-dialog-title`, Fokus beim Öffnen auf dem ersten Feld bzw. der sicheren Aktion, Fokus bleibt im Dialog, Escape schließt, danach Fokus zurück zum Auslöser.
- Gefährliche Aktionen benennen das Objekt („Konto „LKoch“ löschen“) und nutzen die Gefahr-Variante des Knopfs. Endgültiges Löschen aus der Verwaltung oder der Dateiablage heißt auf dem Knopf „Endgültig löschen“.
- Aktionen stehen rechtsbündig (`.dialog-actions`): „Abbrechen“, „Schließen“ bzw. die sichere Aktion zuerst, die Haupt- oder Gefahr-Aktion rechts daneben. Diese Reihenfolge gilt auch im Dokument, damit Fokus und Tastatur zuerst die sichere Aktion erreichen.
- Unter `--breakpoint-compact` füllt der Dialog die Breite bis auf `--space-2` Rand.

### Druckansicht

- Was zum Ausdrucken gedacht ist (Zugangszettel nach dem Kontenimport), ist ein eigener Block direkt im `body`, den nur `@media print` zeigt. Alles andere, auch die Seitenleiste, wird dabei ausgeblendet.
- Gedruckt wird in jedem Skin gleich: `--print-ink` auf `--print-paper` (schwarz auf weiß), ohne Texturen und Schatten. Ein zusammengehöriger Abschnitt (ein Zettel) bricht nicht über zwei Seiten.

### Leere Zustände

- Mittig in der Fläche: Icon `--space-12` in `--text-muted`, ein Satz in `--text-md` (was hier erscheint), darunter ggf. eine Aktion.
- Drei Fälle sind unterscheidbar: leer („Noch keine Dateien in „Patches“.“ mit „Hochladen“, wenn erlaubt), kein Recht („Dafür fehlt dir das Recht.“), Fehler („Laden fehlgeschlagen.“ mit „Erneut versuchen“).
- Ein vierter Fall „erledigt“ sagt, dass nichts mehr offen ist (Benachrichtigungspanel: „Alles gelesen“): Haken `--icon-md` in `--accent` auf einer runden Kachel `--space-12` in `--accent-subtle`. Ein optionaler Titel steht fett in `--text-primary` über dem Satz, der dann in `--text-muted` steht.

### Ladeplatzhalter

- Skelettzeilen in Form und Größe des späteren Inhalts, Fläche `--surface-raised`, `--radius-sm`, ohne Text.
- Sie pulsieren mit `--duration-normal`-basierter Animation nur ohne `prefers-reduced-motion`. Im CS-1.6-Skin stehen sie still.
- Der Bereich trägt `aria-busy="true"`, ein visuell verstecktes „Lädt …“ informiert Screenreader.

### Turnierbaum

- Je Runde eine Spalte der Breite `--width-match` mit Rundenname als Überschrift und der Startzeit darunter, für Screenreader eine Überschrift mit der Liste ihrer Spiele. Spalten stehen mit `--space-6` Abstand, jedes Spiel mittig zwischen den beiden, die zu ihm führen. Freilose lassen ihren Platz leer. Das Spiel um Platz 3 steht unter dem Finale.
- Ein Spiel ist eine Fläche in `--surface-raised` mit `--edge-raised`: oben Spielnummer und Zustand als Punkt plus Text, darunter die zwei Teilnehmer mit Stand. Der Sieger ist fett und trägt einen Haken, der Verlierer steht in `--text-muted`, die eigene Seite trägt „Du“. Offene Plätze nennen ihre Herkunft („Sieger Spiel 5“) in `--text-muted`.
- Verbindungslinien in `--line-input`.
- Passt der Baum nicht, scrollt er in seinem eigenen Bereich, nie die Seite. Beim Öffnen ist die laufende Runde sichtbar.
- Ein Klick auf ein Spiel öffnet es nach „Listen mit Detailpanel“ (Auswahl in der Adresse: `?match=…`), die Auswahl mit `--state-selected` und einem Rand in `--accent` (in Catppuccin Mocha ist `--state-selected` so hell wie die Spielfläche). Beim Öffnen scrollt der Baum zum gewählten Spiel. Der Reiter ist so breit wie der Editor (`--width-editor`).
- Unter `--breakpoint-narrow` zeigt der Baum eine Runde auf einmal, gewählt per Segment-Auswahl (ab vier Runden per Auswahlfeld) und vorbelegt mit der laufenden. Unter jedem Spiel steht, wohin es führt („Sieger ins Finale“). Linien entfallen.
- Zustände eines Spiels: „Wartet“ und „Beendet“ neutral, „Spielbereit“ `success`, „Gemeldet“ `warning`, „Strittig“ `danger`.
- „Dein Spiel“: wer mitspielt, sieht über dem Baum eine erhabene Leiste (`--surface-raised`, `--edge-raised`, `--radius-lg`) mit dem nächsten Schritt und höchstens einem Knopf. Er ist primär, wenn eine eigene Aktion ansteht und kein Spiel offen ist. Ist das eigene Spiel im Detailpanel offen, entfällt die Leiste.
- Warten strittige Ergebnisse auf die Turnierleitung, steht für sie unter dem Kopf auf jedem Reiter ein `Notice` mit dem Link „2 Ergebnisse warten auf dich“, der das erste öffnet.
- Ein kampflos entschiedenes Spiel ist „Beendet“, beim Sieger steht „Kampflos“ statt eines Stands. Wer ausgeschieden ist, trägt im Baum „Ausgeschieden“, in Teilnehmer- und Teamliste und im Detailpanel einen Punkt `warning` mit demselben Text. Ein Platz, auf den niemand mehr kommt, heißt „Kein Teilnehmer“.
- Die Turnierleitung korrigiert im Detailpanel mit „Ergebnis korrigieren“ (nie primär). Ausscheiden und seine Rücknahme liegen im Zeilenmenü des Teilnehmers bzw. Teams. Verliert dabei ein anderes Spiel Meldung oder Ergebnis, und bei jeder Rücknahme, nennt ein Dialog vorher, wer weiterkommt und welche Spiele geleert werden, je Spiel mit Nummer, Runde, Gegnern und Stand. Sein Knopf ist `danger`, wenn etwas gelöscht wird.

### Turniertabelle

- Reiter „Tabelle“ (Jeder gegen jeden) bzw. „Gruppen“: je Gruppe eine Überschrift, bei Gruppen der Satz, wer weiterkommt, die Tabelle und darunter die Spieltage mit ihrer Startzeit. „Dein Spiel“ und das Detailpanel verhalten sich wie beim Turnierbaum. Der Reiter ist so breit wie der Editor (`--width-editor`).
- Spalten: Platz, Teilnehmer bzw. Team, Spiele, Siege, Unentschieden, Niederlagen, Differenz, Punkte. Zahlen stehen rechtsbündig mit Tabellenziffern. Kurze Überschriften („Sp.“, „Pkt.“) haben den vollen Namen für Screenreader. Die eigene Zeile ist mit `--state-selected` hinterlegt und trägt „Du“. Ausgeschiedene stehen unten mit Punkt `warning`.
- Unter `--breakpoint-narrow` bleibt es eine Tabelle: Siege, Unentschieden und Niederlagen entfallen. Das ist eine bewusste Ausnahme von „Tabellen als Karten“, weil sich eine Rangfolge sonst nicht vergleichen lässt.
- Ein Spiel ist eine Listenzeile mit Nummer, beiden Gegnern, Stand (sonst „gegen“, „kampflos“) und Zustand. Der Sieger ist fett.
- Vor dem Start der K.-o.-Phase zeigt der Turnierbaum die Paarungen mit ihrer Herkunft („1. Gruppe A“). Die Turnierleitung startet sie mit der primären Aktion „K.-o.-Phase starten“ im Kopf, sobald alle Gruppenspiele ein Ergebnis haben.

### Rangliste

- Reiter „Rangliste“, so breit wie der Editor (`--width-editor`): „Dein Spiel“, die Rangliste und darunter alle Versuche, je mit Überschrift. Ein Detailpanel gibt es nicht.
- Die Rangliste ist eine Turniertabelle mit Platz, Teilnehmer bzw. Team, Versuche und bestem Wert. Ohne gültigen Versuch steht „–“. Alle Spalten bleiben auch unter `--breakpoint-narrow`.
- Ein Versuch ist eine Listenzeile mit Teilnehmer, Wert, wer ihn wann gemeldet hat und Zustand als Punkt plus Text („Offen“ `warning`, „Gültig“ `success`, „Abgelehnt“ `danger`). Offene stehen oben. Die Turnierleitung hat an offenen „Bestätigen“ und „Ablehnen“, an gültigen „Ablehnen“ im Zeilenmenü. Ablehnen fragt nach.
- Gemeldet („Versuch melden“ in „Dein Spiel“, primär) und eingetragen („Versuch eintragen“ über der Liste) wird in einem Dialog.
- Die Turnierleitung schließt mit „Rangliste abschließen“ im Kopf ab und öffnet mit „Wieder öffnen“, beide nicht primär. Offene Versuche zählen im `Notice` „… warten auf dich“.
- Wer noch nicht angemeldet ist, sieht in „Dein Spiel“ den Weg „Zur Anmeldung“.

## Tokens im Code

- Stylesheets in `src/` verwenden für Farben und Pixelmaße ausschließlich `var(--…)`. Literale Werte stehen nur in `tokens.css` und im Token-Block eines Skins. `em`, `rem`, `%`, `fr`, `vh`/`vw`, Zahlen ohne Einheit und `0` sind erlaubt, wenn sie relativ sind (etwa `1.5` als Zeilenhöhe, `1fr` als Spalte).
- Eine Feature-Datei darf eigene Custom Properties nur als Verweis definieren (`--row-gap: var(--space-3)`), nicht mit Literalwerten.
- `npm run check:styles` ([Prüfung](../scripts/check-styles.mjs), Teil von `npm run check`) meldet Verstöße mit Datei, Zeile und Regel: `no-color-literal`, `no-px-literal`, `no-token-outside-token-file`, `media-breakpoint`. Ausnahmen gibt es nicht.
- Inline-Stile in TSX gibt es nur für berechnete Positionen (Tooltip, Menüplatzierung).
- Abstände und Größen, die nicht auf der Skala liegen, sind kein Grund für ein neues Token: auf die nächste Stufe runden.
