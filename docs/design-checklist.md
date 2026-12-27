# Design checklist

Short version of [`docs/design-system.md`](design-system.md) for reviews and new interfaces. When in doubt or for exact values, look up the named section there specifically (`grep -n "^### <section>" docs/design-system.md`, then read only that range), not the whole file. If the two disagree, `design-system.md` applies.

Only rules that no tool checks stand here. `npm run check:styles` already reports: colour and pixel literals, media queries off the breakpoints, border colours that are no edge or line token, times in transitions and animations that are no `--duration-*` token, file kind icons outside `FileTypeTile` and a hand-built “more” button outside `RowMenu`. A new pattern becomes a component, a gallery entry, a rule here and, where possible, a check there, all in the same step.

Skins: Catppuccin Mocha (default, soft and flat), CS 1.6 (square, 3D edges, pixel font only in headings and the brand, no animation), MMO (dark stone, golden edges, serif headings, red primary button), RTS (slate, square iron edges, golden small-caps headings). All use the same components, and they differ only through tokens.

## Frame (→ Principles, Sidebar, Content surface)

- Sidebar on `--surface-ground`, content as a separate surface next to it, no header or footer in app views.
- View head through `ViewHeader`: breadcrumbs only where there is a parent place, page title in `--font-size-page-title`, on the right at most one primary action with one secondary action before it.
- Reading and form views are limited to `--width-prose`, text at most about 75 characters per line. Column views (chat, files, groups) fill the surface and scroll per column. Wide views (home, administration lists) stop at `--width-wide` and stay centred, only chat history and file list may grow further. Reviews also look at 1366×768, 1920×1080, 2560×1440 and 3440×1440 (`LEETNET_UI_SIZES`, see `development.md`).
- Links inside the app use `AppLink`/`ButtonLink`/`IconLink` (no reload).

## Tokens (→ Scales, Skin tokens)

- Spacing and small sizes only from `--space-*` (4 px grid). Font sizes only `--text-*` or the `--font-size-*` roles. Radii `--radius-*`, widths `--width-*`.
- Surfaces instead of frames: cards, lists and panels without lines. Edges only on fields and controls, overlays (`--edge-overlay`) and at focus. `--line-subtle` only between columns and below the head of a list, never between rows.
- Anything filled that may sit on a card or a dialog uses `--fill-subtle`, not `--surface-raised`.
- Accent only for the one main action, the current navigation entry, selection and counters, text colours otherwise.
- Headings through `--font-heading`, `--weight-heading`, `--heading-color`, `--heading-shadow`.

## Components (→ Patterns)

- Use the existing components instead of rebuilding them: `Button` (primary, secondary, ghost, danger), `IconButton`, `SearchField`, `Select`, `Switch`, segmented control, `Chips`/`GroupChip`/`GroupTag`, badge, status dot, avatar (`presence` adds the green online dot with a ring in the colour of the ground via `--avatar-ring`, never draw your own), `PersonLink`, row menu, detail panel, tabs, dropdown, `Card`, dialog, toast, empty state, loading placeholder, `ColorSwatches`.
- A long fixed list of values (time zones) is a `Select`: typing matches the start of the value, the chosen one is in view on opening. Standard identifiers such as `Europe/Berlin` stay untranslated, the label and help text are in both languages.
- The people offered after `@` in a text field are always a `SuggestionList` above the field (the field keeps the focus, `aria-activedescendant`), never a hand-built menu.
- A mentioned account inside a text is always a `Mention` (soft fill, the signed-in account's own mention in the accent), never a hand-built highlight. A highlight inside a text also differs from the text without a visible fill (weight or colour), because `--fill-subtle` is invisible in some skins, and it sets its own colour so that the links of a message text do not override it.
- Reactions to a message are always the `ReactionBar` (six emojis in the floating action bar, the pressed one is the own reaction) and `ReactionChips` (emoji and count below the text, the tooltip names the people, the own chip in the accent with `aria-pressed`), never hand-built buttons.
- Files dropped or pasted on a text field are always an addition to a visible button, never the only way, and the field gets no highlight of its own. A running upload stands as a numbered placeholder with percent where the cursor was, and removing it cancels. Follow-up questions come in a dialog, one file after the other, with the file name on its own wrapping line below the title, and cancelling drops only that file. While it blocks the main action, an info notice right above the actions says why.
- A list of fields of which the user decides how many there are (the answers of a poll) is always `RepeatableFields` (one labelled field per value, remove from the minimum plus one on, "add" below, limits through `min` and `max`), never hand-built rows.
- The result of a poll is always `ResultBars` (one bar per answer, percent and count as text, the own answer marked with a word besides the accent), never hand-drawn bars. It shows only after the own vote or the end.
- An image in the text of a page is always a `PageImage` (rounded, caption below in muted text, “not available” with the alternative text on a soft fill), and a click opens the `ImageViewer` (dialog with previous/next, arrow keys and swipe), never a hand-built lightbox. Full width is the width of the text, medium two thirds and small one third, never larger than the file. In `ScreenDocument` an image takes at most half the height of the text area, uncropped and rounded. In the large view the turn buttons stand left and close right with the initial focus. A dialog or menu never stands inside `.markdown`.
- A slide of the projector view (`/screen`) is always a `ScreenSlide` with `ScreenEntry` blocks, or `ScreenTiles` for totals, never hand-built. The answers of an open poll go into `ScreenEntry options` below the question (two columns, one below `--breakpoint-narrow`), never with votes per answer, each answer on a surface without a line or the accent. Such a slide uses a smaller title, and from the fifth answer on smaller answers and meta, so that eight answers fit without cutting the meta line (a long question ends with "…" after two lines). Totals that stay in sight go into one `ScreenBar` below the slide, left-aligned, clear of the controls. A longer text such as a chosen page goes into `ScreenDocument` with `Markdown plain` (no links or copy buttons, headings stay in the text size, what does not fit is cut also when narrow and a line says so). The slide of a tournament names kind and stage in its label and the tournament in `ScreenSlide heading`, and shows one board of `screen-board.tsx`: `ScreenTree` (at most three rounds with four matches in the first), `ScreenMatches` for a larger round (four columns, never a tree) or `ScreenTables` (at most eight rows per table, four with more than four groups, the rest as a count). The latest results are a slide of their own with `ScreenResults`: at most five rows, the score in the middle and aligned over all rows, both names towards it, tournament and age on a quiet line below, the winner bold with a check. Boards are never opened or scrolled on a wide picture, a winner is bold with a check, a place nobody has reached says “Open”. The tree has its rounds as columns without connecting lines, a match is a block of two lines, round and group names are quiet, semibold and in the body font, tables mark every other row. Such blocks, rows and the answers of a poll are filled with `--surface-sunken` (`--fill-subtle` disappears on the slide in some skins). Below `--breakpoint-narrow` a board is one column that scrolls inside the slide. Large figures are not headings: body font, semibold, tabular figures. Below `--breakpoint-narrow` the controls take their own line under the bar, and their space stays reserved while hidden. Sizes on the projector come only from the `--screen-*` and `--font-size-screen-*` tokens. Nothing that belongs to the signed-in account (toasts, sounds, unread) appears there, and controls hide together with the pointer, sit inside the lower right corner and show again on keyboard focus. A slide has exactly one kind label (`ScreenSlide label`), the overline of an entry may be in the accent, content has no links (people are plain text), at most three running items are listed with the rest as a count, and long titles and texts are clamped, never cut off silently.
- Excerpts in the bell and in toasts are plain one-line text: an `@name` in them is not marked as a `Mention`.
- Groups always as a coloured chip with their name, people always as `PersonLink`, states as a dot plus text.
- Administration lists: the whole row is clickable, the selection is in the address, detail panel on the right (its own view when narrow). Tables only for comparable columns. Row actions in the row menu (shown on row hover or focus, always on touch; `ListRow` `actions`), “Delete” last in `--danger`.
- Forms: label above the field, “(optional)” instead of asterisks, one primary action, cancel as a ghost button.
- An administration tab with a list and its settings shows the list first and then “Settings”, each an `.admin-section` with an h2. The form is an `.admin-form`, the success message a `Notice` below the h2, and a refusal about one field stands at that field (`FormField error`).
- A way aside below the submit of a form card (such as help with the certificate below the sign-in) is a ghost `ButtonLink` of full width, apart by `--space-2` and centred also when it wraps.
- A guide with independent alternatives (one per device) gives each its own `Card` with a numbered list, in the reading width.
- Dialogs only for confirmations and short input. Safe action first, danger action on the right, the object named in the text, “Delete for good” for permanent deletion.
- A save refused because someone else saved first always asks with `VersionConflictDialog` (newer version loaded first and focused, own version to save anyway as danger on the right), long texts with both versions side by side (each column on `--surface-sunken`, the one exception to the soft fill on dialogs, scrolling and focusable, stacked with the newer one first when narrow, its heading a small label and no skin heading), and the own input stays in the `KeptInput` card with read-only fields after loading. Forms without a long text as their subject (dialogs, settings, a tournament) ask without the comparison, keep a group of checkboxes as one line per chosen entry (“None” if nothing was chosen), keep the own input above the form (inside the dialog, if the form is in one), times spelled as elsewhere in the interface. Such a question about the open form is the only dialog that may lie over another one, and closing it returns to the control below. Never overwrite or drop input without it.
- Cards only for separate forms or details, never inside each other, never around a whole reading or editor view.
- Cards with a date head, “Now/Up next” strip, one highlighted card in `--accent-subtle`, time column instead of an icon per programme row, unread dot and group chips only when restricted: see “Home page”.
- No `style` attribute in markup that the server renders: the Content-Security-Policy drops it. A size or position from data is an SVG attribute (`ResultBars`) or a `data-` attribute with rules in the stylesheet (`Bracket`). Client code may set `element.style` after mounting, as menus and tooltips do when they open. `check:styles` reports `style={` outside `Select` and `Tooltip`, and the browser tests fail on every violation.
- A technical log (who did what, when) is always a `LogList`: one monospaced line per entry with time (`formatLogTime`), actor, action key and sentence, newest first, without lines between rows, never a table or cards. Time and key are muted, a target that still exists is a link inside the sentence, the sentences stay English (`lang="en"`). When narrow, action and sentence take their own lines. The hover only helps reading across a line, a line is not clickable. A missing value is a dash with a text for screen readers. Older lines load when the end comes into view, with a button as the way by keyboard and after a failure.
- In a filter bar with labelled fields (such as a period as “From” and “To”) all controls align at the bottom, and when narrow each field takes a full line.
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
