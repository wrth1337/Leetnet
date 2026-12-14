# Design checklist

Short version of [`docs/design-system.md`](design-system.md) for reviews and new interfaces. When in doubt or for exact values, look up the named section there specifically (`grep -n "^### <section>" docs/design-system.md`, then read only that range), not the whole file. If the two disagree, `design-system.md` applies.

Skins: Catppuccin Mocha (default, soft and flat), CS 1.6 (square, 3D edges, pixel font only in headings and the brand, no animation), MMO (dark stone, golden edges, serif headings, red primary button), RTS (slate, square iron edges, golden small-caps headings). All use the same components, and they differ only through tokens.

## Frame (→ Principles, Sidebar, Content surface)

- Sidebar on `--surface-ground`, content as a separate surface next to it, no header or footer in app views.
- View head through `ViewHeader`: breadcrumbs only where there is a parent place, page title in `--font-size-page-title`, on the right at most one primary action with one secondary action before it.
- Reading and form views are limited to `--width-prose`, text at most about 75 characters per line. Column views (chat, files, groups) fill the surface and scroll per column.
- Links inside the app use `AppLink`/`ButtonLink`/`IconLink` (no reload).

## Tokens (→ Scales, Skin tokens)

- Spacing and small sizes only from `--space-*` (4 px grid). Font sizes only `--text-*` or the `--font-size-*` roles. Radii `--radius-*`, widths `--width-*`. Media queries only `800px`/`801px` or `520px`.
- Surfaces instead of frames: cards, lists and panels without lines. Edges only on fields and controls, overlays (`--edge-overlay`) and at focus. `--line-subtle` only between columns and below the head of a list, never between rows.
- Anything filled that may sit on a card or a dialog uses `--fill-subtle`, not `--surface-raised`.
- Accent only for the one main action, the current navigation entry, selection, counters and own chat messages, text colours otherwise.
- Headings through `--font-heading`, `--weight-heading`, `--heading-color`, `--heading-shadow`.
- No fixed colour or pixel values outside the tokens.

## Components (→ Patterns)

- Use the existing components instead of rebuilding them: `Button` (primary, secondary, ghost, danger), `IconButton`, `SearchField`, `Select`, `Switch`, segmented control, `Chips`/`GroupChip`/`GroupTag`, badge, status dot, avatar, `PersonLink`, row menu, detail panel, tabs, dropdown, `Card`, dialog, toast, empty state, loading placeholder, `ColorSwatches`.
- Groups always as a coloured chip with their name, people always as `PersonLink`, states as a dot plus text.
- Administration lists: the whole row is clickable, the selection is in the address, detail panel on the right (its own view when narrow). Tables only for comparable columns. Row actions in the row menu (frameless button, shown on row hover or focus, always on touch; `ListRow` `actions`), “Delete” last in `--danger`. Files show `FileTypeTile` by kind.
- Forms: label above the field, “(optional)” instead of asterisks, one primary action, cancel as a ghost button.
- Dialogs only for confirmations and short input. Safe action first, danger action on the right, the object named in the text, “Delete for good” for permanent deletion.
- Cards only for separate forms or details, never inside each other, never around a whole reading or editor view.
- Cards with a date head, “Now/Up next” strip, one highlighted card in `--accent-subtle`, time column instead of an icon per programme row, unread dot and group chips only when restricted: see “Home page”.
- Native checkboxes and radios. On/off with immediate effect as a `Switch`.

## States (→ States, Button hover)

- Hover through `--state-hover` (never only the text colour). The primary button lights up, with no additional frame.
- Focus ring visible on `:focus-visible`, never removed, inside in dense lists.
- Selected: `--state-selected`, semibold, `aria-current`/`aria-selected`.
- Disabled: `--text-disabled`, native `disabled`, reason in a tooltip or help text.
- Error: field border `--danger`, message below with an icon, `aria-invalid`/`aria-describedby`.
- Empty states are distinguishable: empty, no permission, error, done. Loading: skeletons only after 300 ms.

## 390 px (→ Sidebar, Lists with a detail panel, Tables, Dialogs)

- No horizontal scrolling, nothing cut off or overlapping.
- Sidebar behind a menu button in a narrow top bar. Tables as cards, detail panel as its own view with “Back”, dialogs at almost full width.
- Touch targets at least `--space-11`.

## Readability (→ Contrast)

- Text at least 4.5:1, focus and field borders 3:1. Only `--text-primary` on `--surface-strong`.
- Long names wrap or truncate cleanly. Colour never carries meaning alone.
