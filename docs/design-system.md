# Leetnet design system “Klar”

Binding basis for every new interface from v0.2.5 on. It implements direction B “Klar” from the [design canvas “LANtern v0.5 – Designrichtungen”](https://claude.ai/artifact/VkjZ5koq5zjtpv2vQnhE4E) (artboards “B „Klar“ · Chat” and “B „Klar“ · Verwaltung”) and applies to all skins.

The tokens are in [`src/ui/skins/base/tokens.css`](../src/ui/skins/base/tokens.css) (the same for all skins) and in the token block `[data-skin='<id>']` of the skin files [`catppuccin-mocha.css`](../src/ui/skins/catppuccin-mocha.css), [`cs16.css`](../src/ui/skins/cs16.css), [`mmo.css`](../src/ui/skins/mmo.css) and [`rts.css`](../src/ui/skins/rts.css). The tables of this document are the source: a unit test ([`skins.test.ts`](../tests/unit/skins.test.ts)) checks that names and values in the document and the stylesheets match.

## Principles

- **Sidebar and content surface.** The sidebar lies on the ground surface, the content next to it as a separate surface across the full remaining width. App views have no header and no footer.
- **Surfaces instead of frames.** Cards, lists and panels stand out through surface levels and spacing, not through lines. Edges remain on input fields and controls (at least 3:1), around overlays (menus, popovers, dialogs, toasts) and at focus. A dividing line (`--line-subtle`) separates only columns and the head of a list from its content, never rows. CS 1.6, MMO and RTS share this structure and keep their bevelled edges.
- **Calm typography.** Base size 14 px, few sizes, weight instead of size for emphasis. Headings use `--font-heading` (in the CS 1.6 skin the pixel font, nowhere else) and therefore always `--heading-color` and `--heading-shadow` too. A skin colours headings only through these tokens, never through a list of classes.
- **Accent sparingly.** The accent marks the one main action of a view, selection and counters. Everything else stays in text colours.
- **Chips and status dots instead of text.** Groups appear as chips, states (connected, active, deactivated) as a coloured dot plus text or `aria-label`, because colour never carries the meaning alone.
- **Detail panel instead of a chain of dialogs.** Lists in the administration open the chosen row in a panel on the right. Dialogs remain for confirmations and short input.
- **All skins are equal.** The components are the same and only the tokens differ: Catppuccin Mocha soft and flat. CS 1.6 square with 3D edges, olive surfaces, yellow accent and hard changes without animation. MMO dark stone with a golden bevel, golden serif headings and a red primary button. RTS cool slate with square iron edges and rivets, golden small-caps headings, a royal blue primary button and strong team colours. A skin file may decorate outside its token block (only with `var(--…)`), but may change neither the sizes nor the arrangement of the components.

## Scales for all skins

These tokens are in `tokens.css` under `:root`. Skins do not override them.

### Spacing and small sizes (4 px grid)

The index is the multiple of 4 px. The same scale applies to padding and margins, gaps, offsets and small fixed sizes (icons, avatars, control heights). `--space-0-5` serves only optical correction (such as badge padding top and bottom), not as layout spacing.

| Token | Value | Typical use |
| --- | --- | --- |
| `--space-0-5` | `2px` | Optical correction, badge padding top/bottom |
| `--space-1` | `4px` | Gap icon–counter, chip gap |
| `--space-2` | `8px` | Gap in rows, row padding, distance of the content surface to the window edge |
| `--space-3` | `12px` | Gap avatar–text, horizontal field padding |
| `--space-4` | `16px` | Padding of list heads and columns |
| `--space-5` | `20px` | Padding of conversation and detail areas |
| `--space-6` | `24px` | Distance between sections |
| `--space-7` | `28px` | Horizontal margins of the content surface, small avatar |
| `--space-8` | `32px` | Small control height (filter, icon button) |
| `--space-9` | `36px` | Default control height, avatar in lists |
| `--space-10` | `40px` | Large control height (send) |
| `--space-11` | `44px` | Minimum size of touch targets below `--breakpoint-narrow` |
| `--space-12` | `48px` | Large section distance, icon in empty states |
| `--space-14` | `56px` | Avatar in the detail panel |
| `--space-16` | `64px` | Distance above empty states |
| `--space-24` | `96px` | Large page distance (sign in) |

### Typography

| Token | Value | Use |
| --- | --- | --- |
| `--text-xs` | `12px` | Small uppercase labels (sidebar, panels, home cards), badges, table head |
| `--text-sm` | `13px` | Preview texts in lists, filters, breadcrumbs, help texts |
| `--text-md` | `14px` | Body text, controls, list rows (base size) |
| `--text-lg` | `16px` | Conversation titles, section titles in panels |
| `--text-xl` | `18px` | Section titles, title in the detail panel and of list columns |
| `--text-2xl` | `22px` | Page title of the content surface |
| `--text-3xl` | `28px` | Sign in, titles of large empty states |
| `--leading-tight` | `1.25` | Headings, single-line controls |
| `--leading-normal` | `1.5` | Body text, messages |
| `--weight-regular` | `400` | Body text |
| `--weight-medium` | `500` | Counters next to titles, segmented selection |
| `--weight-semibold` | `600` | Names in lists, current navigation entry, buttons |
| `--weight-bold` | `700` | Page title, initials, badges |

Five size levels keep a view readable: page title (28 px), section title (18 px), the most important line of a row or card (16 px), body text (14 px) and meta (13 px, `--text-muted`). Headings, titles and meta lines take the role tokens below (`--font-size-page-title`, `--font-size-section-title`, `--font-size-row-title`, `--font-size-entry-heading`, `--font-size-meta`), never a `--text-*` step (`check:styles`, rule `type-role`). Meta is what says when, where, who or how much below or beside a title.

Headings additionally set `--font-heading`, `--weight-heading`, `--heading-color` and `--heading-shadow` (skin). Numbers in tables and counters use `font-variant-numeric: tabular-nums`.

### Lines, focus, icons, widths and breakpoints

| Token | Value | Use |
| --- | --- | --- |
| `--print-ink` | `#000` | Text and lines on paper |
| `--print-paper` | `#fff` | Paper |
| `--hairline` | `1px` | Dividing lines, borders without a skin edge, visually hidden elements |
| `--focus-ring-width` | `2px` | Width of the focus ring |
| `--focus-ring-offset` | `2px` | Offset of the focus ring |
| `--icon-sm` | `16px` | Icons in buttons, fields, lists |
| `--icon-md` | `20px` | Icons of the sidebar and free-standing icon buttons |
| `--width-sidebar` | `240px` | Sidebar |
| `--width-list` | `320px` | List column (chats, categories, groups) |
| `--width-detail-panel` | `360px` | Detail panel on the right |
| `--width-match` | `240px` | Column of a round in the tournament bracket |
| `--width-dialog-sm` | `440px` | Confirmation dialog |
| `--width-dialog-md` | `560px` | Dialog with a form |
| `--width-prose` | `720px` | Reading width for pages, announcements and forms |
| `--width-editor` | `960px` | Editor for pages and announcements |
| `--width-wide` | `1600px` | Home page and administration lists: they fill the surface up to this width and stay centred on QHD and ultrawide screens |
| `--breakpoint-compact` | `520px` | Phone: one column, dialogs across the full width |
| `--breakpoint-narrow` | `800px` | Sidebar behind a menu button, tables as cards, detail panel as its own view |
| `--hover-brightness` | `1.25` | Lighting up of the primary button on hover |
| `--skeleton-delay` | `300ms` | Delay before a loading placeholder appears, so quick loads show none |

### Projector view

Sizes of `/screen`, which grow with the window. The floors keep the view usable in a small window.

| Token | Value | Use |
| --- | --- | --- |
| `--screen-unit` | `min(1vw, 1.778vh)` | A hundredth of the width of a 16:9 picture that fits the window |
| `--screen-space` | `max(var(--space-4), calc(var(--screen-unit) * 3))` | Margins and gaps |
| `--font-size-screen-meta` | `max(var(--text-md), calc(var(--screen-unit) * 1.8))` | Kind of a slide, overline of an entry |
| `--font-size-screen-text` | `max(var(--text-lg), calc(var(--screen-unit) * 2.4))` | Text of an announcement, details of an entry |
| `--font-size-screen-heading` | `max(var(--text-xl), calc(var(--screen-unit) * 3.4))` | LAN name, clock, titles of a list |
| `--font-size-screen-title` | `max(var(--text-2xl), calc(var(--screen-unit) * 5))` | Heading of an entry |

Media queries cannot read custom properties. They therefore use the numbers of the `--breakpoint-*` tokens directly: `max-width: 800px` or `min-width: 801px`. The stylesheet rule allows only these values in `@media`.

## Skin tokens

Every skin defines all of the following tokens in its block `[data-skin='<id>']`. A new skin is a further column.

### Surface levels

From bottom to top: ground → content → raised → strong. Sunken and overlay stand beside them.

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Use |
| --- | --- | --- | --- | --- | --- |
| `--surface-ground` | `#11111b` | `#2f3529` | `#0b0a08` | `#0c0e11` | App background, sidebar |
| `--surface-content` | `#1e1e2e` | `#4c5844` | `#1a1611` | `#1a1d22` | Content surface next to the sidebar |
| `--surface-raised` | `#25253a` | `#4c5844` | `#241f18` | `#252a31` | Cards, chips. In CS 1.6 set apart by `--edge-raised` |
| `--surface-strong` | `#45475a` | `#3e4637` | `#3a3126` | `#3a414b` | Chip on a raised surface, pressed button |
| `--surface-sunken` | `#181825` | `#3e4637` | `#0f0d0a` | `#101317` | Input fields, search fields, progress track |
| `--surface-overlay` | `#313244` | `#4c5844` | `#1f1a14` | `#20242a` | Menus, dialogs, toasts |
| `--fill-subtle` | `rgb(205 214 244 / 0.1)` | `var(--surface-raised)` | `var(--surface-raised)` | `var(--surface-raised)` | Filled things that must show on every surface: secondary buttons, badges, loading placeholders |
| `--backdrop` | `rgb(17 17 27 / 0.7)` | `rgb(0 0 0 / 0.6)` | `rgb(0 0 0 / 0.7)` | `rgb(0 0 0 / 0.7)` | Dimming behind dialogs |

### Text and accent

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Use |
| --- | --- | --- | --- | --- | --- |
| `--text-primary` | `#cdd6f4` | `#dedfd6` | `#f3ead7` | `#ecebe4` | Body text, titles |
| `--text-secondary` | `#bac2de` | `#d0d4c9` | `#e2d6bc` | `#d4d6d8` | Navigation entries, preview texts |
| `--text-muted` | `#a6adc8` | `#c8ccbf` | `#c2b396` | `#a9b0b8` | Meta, times, section heads, placeholders |
| `--text-disabled` | `#7f849c` | `#aeb4a7` | `#7d7262` | `#6b727b` | Disabled controls (exempt from the contrast rule) |
| `--accent` | `#cba6f7` | `#e9c987` | `#f2c94c` | `#fcd312` | Main action, counters, selection mark |
| `--on-accent` | `#11111b` | `#292c21` | `#1a1206` | `#14110a` | Text on `--accent` |
| `--accent-subtle` | `rgb(203 166 247 / 0.14)` | `#292c21` | `#3a2e12` | `#3a3210` | Admin chip, icon tile of the chosen room |
| `--link` | `#89b4fa` | `#e8de8a` | `#8cc4ff` | `#7fb2ff` | Links in body text (always underlined) |
| `--focus` | `#b4befe` | `#e9c987` | `#ffe28a` | `#ffe066` | Focus ring |

### Status

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Use |
| --- | --- | --- | --- | --- | --- |
| `--success` | `#a6e3a1` | `#b8d68a` | `#7ddf64` | `#5fd35a` | Connected, active, saved |
| `--success-subtle` | `rgb(166 227 161 / 0.14)` | `#292c21` | `#16280f` | `#10270f` | Background of success message and badge |
| `--warning` | `#f9e2af` | `#f0d890` | `#ffb057` | `#ffa53a` | Notice, connection interrupted |
| `--warning-subtle` | `rgb(249 226 175 / 0.14)` | `#292c21` | `#2e1f0a` | `#2e1d08` | Background of notice and badge |
| `--danger` | `#f38ba8` | `#ffc4b3` | `#ff8a7a` | `#ff7b6e` | Error, danger button, invalid field |
| `--danger-subtle` | `rgb(243 139 168 / 0.14)` | `#292c21` | `#33120e` | `#33100e` | Background of error message and badge |

### Lines and states

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Use |
| --- | --- | --- | --- | --- | --- |
| `--line-subtle` | `rgb(205 214 244 / 0.07)` | `#292c21` | `rgb(212 172 82 / 0.22)` | `rgb(150 160 175 / 0.22)` | Dividing lines between columns and below the head of a list |
| `--line-input` | `#7f849c` | `#aeb4a7` | `#8f783f` | `#7c8794` | Single-colour border of fields, switches, checkboxes (at least 3:1) |
| `--state-hover` | `rgb(205 214 244 / 0.05)` | `rgb(222 223 214 / 0.06)` | `rgb(242 201 76 / 0.09)` | `rgb(127 178 255 / 0.1)` | Overlay on hover over rows and ghost buttons |
| `--state-selected` | `#2c2c43` | `#3e4637` | `#2e2619` | `#2c3440` | Chosen row, current navigation entry |
| `--selection` | `rgb(203 166 247 / 0.35)` | `rgb(233 201 135 / 0.35)` | `rgb(242 201 76 / 0.35)` | `rgb(60 100 230 / 0.5)` | Text selection |

### Avatars

Initials avatars choose their colour stably from the account ID (`id mod 4`).

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Use |
| --- | --- | --- | --- | --- | --- |
| `--avatar-1` | `#fab387` | `#6b5c3a` | `#7a3b1d` | `#b0211c` | Avatar colour 1 |
| `--avatar-2` | `#cba6f7` | `#5e6b47` | `#4a2f6b` | `#1f45c4` | Avatar colour 2 |
| `--avatar-3` | `#a6e3a1` | `#475a66` | `#2f5a2a` | `#137a66` | Avatar colour 3 |
| `--avatar-4` | `#89b4fa` | `#664652` | `#1f4a73` | `#5b2a8f` | Avatar colour 4 |
| `--avatar-text` | `#11111b` | `#f0f0e6` | `#f3ead7` | `#ffffff` | Initials on all avatar colours |

### Group colours

Every group has a colour from the fixed palette in `src/domain/group-colors.ts`. Every skin maps every colour to the surface, text and border of the group chip: Catppuccin Mocha as a muted tint of the palette, CS 1.6 muted olive, MMO as dark gemstone tones, RTS in strong team colours.

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Use |
| --- | --- | --- | --- | --- | --- |
| `--group-neutral-background` | `#45475a` | `#5a6a50` | `#3a342b` | `#3b4452` | Neutral: surface |
| `--group-neutral-text` | `#cdd6f4` | `#f0f0e6` | `#f3ead7` | `#ffffff` | Neutral: text |
| `--group-neutral-edge` | `transparent` | `#8c9a7c` | `#8a7a56` | `#8b96a8` | Neutral: border |
| `--group-red-background` | `#53303f` | `#6e3128` | `#5c1512` | `#a31a15` | Red: surface |
| `--group-red-text` | `#f5b3c4` | `#ffe3dc` | `#ffd9c9` | `#ffffff` | Red: text |
| `--group-red-edge` | `transparent` | `#b0675a` | `#b8553f` | `#e8605a` | Red: border |
| `--group-orange-background` | `#533a2f` | `#74461a` | `#5e3008` | `#9a4a00` | Orange: surface |
| `--group-orange-text` | `#fcc7a6` | `#ffe9cc` | `#ffd9a8` | `#ffffff` | Orange: text |
| `--group-orange-edge` | `transparent` | `#b9824a` | `#c07f30` | `#f29a3c` | Orange: border |
| `--group-yellow-background` | `#4c4433` | `#645a14` | `#4d3d05` | `#fcd312` | Yellow: surface |
| `--group-yellow-text` | `#f9e2af` | `#fff3b0` | `#ffe58a` | `#17130a` | Yellow: text |
| `--group-yellow-edge` | `transparent` | `#ab9d46` | `#b59a2c` | `#fff08a` | Yellow: border |
| `--group-green-background` | `#31473a` | `#2f5a22` | `#143f17` | `#11651f` | Green: surface |
| `--group-green-text` | `#bdeab9` | `#dcf5cc` | `#c4f0b4` | `#ffffff` | Green: text |
| `--group-green-edge` | `transparent` | `#6c9a56` | `#4f9a45` | `#4cc261` | Green: border |
| `--group-teal-background` | `#264648` | `#1f5750` | `#0b3f3c` | `#0c6455` | Teal: surface |
| `--group-teal-text` | `#a8e8dd` | `#d0f2ea` | `#b2efe4` | `#ffffff` | Teal: text |
| `--group-teal-edge` | `transparent` | `#57958a` | `#37958a` | `#35c0a8` | Teal: border |
| `--group-blue-background` | `#2c3a5c` | `#2c4a66` | `#132f5c` | `#1f45c4` | Blue: surface |
| `--group-blue-text` | `#b5cefb` | `#dbeaf8` | `#c3dcff` | `#ffffff` | Blue: text |
| `--group-blue-edge` | `transparent` | `#6288ac` | `#4676bd` | `#6d90ff` | Blue: border |
| `--group-purple-background` | `#413357` | `#4c3a64` | `#351a55` | `#5b2a8f` | Purple: surface |
| `--group-purple-text` | `#dcc2fa` | `#ebe0f8` | `#e4cdff` | `#ffffff` | Purple: text |
| `--group-purple-edge` | `transparent` | `#8a72a8` | `#8456b8` | `#a972e0` | Purple: border |
| `--group-pink-background` | `#523352` | `#6a3456` | `#551439` | `#9c1f68` | Pink: surface |
| `--group-pink-text` | `#f7ceea` | `#fbe0f0` | `#ffcde8` | `#ffffff` | Pink: text |
| `--group-pink-edge` | `transparent` | `#a96a90` | `#b4528a` | `#ec6cb4` | Pink: border |

### Shape: edges, radii, shadows

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Use |
| --- | --- | --- | --- | --- | --- |
| `--border-width` | `1px` | `1px` | `2px` | `2px` | Width of all skin edges |
| `--edge-raised` | `transparent` | `#8c9284 #292c21 #292c21 #8c9284` | `#c9a14a #5c4317 #5c4317 #c9a14a` | `#8a939e #2b3036 #2b3036 #8a939e` | Border colours of raised surfaces (four values possible) |
| `--edge-sunken` | `#7f849c` | `#292c21 #8c9284 #8c9284 #292c21` | `#4a3814 #a8884a #a8884a #4a3814` | `#4d5662 #7c8794 #7c8794 #4d5662` | Border colours of sunken surfaces and fields |
| `--edge-overlay` | `rgb(205 214 244 / 0.08)` | `#8c9284 #292c21 #292c21 #8c9284` | `#c9a14a #5c4317 #5c4317 #c9a14a` | `#8a939e #2b3036 #2b3036 #8a939e` | Border colours of overlays: menus, popovers, tooltips, dialogs, toasts, upload panel |
| `--radius-sm` | `8px` | `0` | `2px` | `0` | Small buttons in rows, copy button |
| `--radius-md` | `10px` | `0` | `3px` | `0` | Buttons, fields, navigation entries, list rows |
| `--radius-lg` | `14px` | `0` | `4px` | `0` | Cards, panels |
| `--radius-xl` | `18px` | `0` | `4px` | `0` | Content surface and dialogs |
| `--radius-full` | `999px` | `0` | `999px` | `999px` | Chips, badges, avatars, status dots |
| `--content-inset` | `var(--space-2)` | `0` | `var(--space-2)` | `var(--space-2)` | Distance of the content surface to the window edge |
| `--shadow-raised` | `0 4px 16px rgb(0 0 0 / 0.25)` | `none` | `0 6px 20px rgb(0 0 0 / 0.55)` | `0 4px 12px rgb(0 0 0 / 0.6)` | Content surface |
| `--shadow-overlay` | `0 12px 32px rgb(0 0 0 / 0.45)` | `none` | `0 18px 48px rgb(0 0 0 / 0.75)` | `0 14px 36px rgb(0 0 0 / 0.8)` | Menus, dialogs, toasts |

### Fonts, icons, motion

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Use |
| --- | --- | --- | --- | --- | --- |
| `--font-body` | `'Inter', system-ui, sans-serif` | `'Inter', system-ui, sans-serif` | `'Inter', system-ui, sans-serif` | `'Inter', system-ui, sans-serif` | Body text and controls |
| `--font-heading` | `'Inter', system-ui, sans-serif` | `'Arial Pixel', 'Pixelify Sans', sans-serif` | `'Marcellus', 'Inter', Georgia, serif` | `'Cinzel', 'Inter', Georgia, serif` | Headings, brand, panel titles |
| `--weight-heading` | `650` | `normal` | `normal` | `700` | Weight of the headings |
| `--heading-color` | `currentColor` | `currentColor` | `var(--accent)` | `var(--accent)` | Colour of all headings. The base stylesheets set it wherever they use `--font-heading` |
| `--heading-shadow` | `none` | `none` | `var(--hairline) var(--hairline) 0 var(--surface-ground)` | `var(--hairline) var(--hairline) 0 var(--surface-ground)` | Their text shadow |
| `--font-size-brand` | `var(--text-md)` | `var(--text-xl)` | `var(--text-lg)` | `var(--text-md)` | LAN name next to the brand mark. The pixel font looks smaller at the same size and therefore sits two steps higher |
| `--font-size-dialog-title` | `var(--text-lg)` | `var(--text-2xl)` | `var(--text-xl)` | `var(--text-lg)` | Dialog title, for the same reason |
| `--font-size-column-title` | `var(--text-xl)` | `var(--text-3xl)` | `var(--text-2xl)` | `var(--text-xl)` | Title of a list column (“Chats”, “New chat”), of a detail panel and of a chosen group, for the same reason |
| `--font-size-conversation-title` | `var(--text-lg)` | `var(--text-2xl)` | `var(--text-xl)` | `var(--text-lg)` | Conversation title, for the same reason |
| `--font-size-page-title` | `var(--text-3xl)` | `var(--text-3xl)` | `var(--text-3xl)` | `var(--text-2xl)` | Page title in the head of a view, for the same reason |
| `--font-size-section-title` | `var(--text-xl)` | `var(--text-2xl)` | `var(--text-xl)` | `var(--text-xl)` | Section title below the page title, for the same reason |
| `--font-size-row-title` | `var(--text-lg)` | `var(--text-lg)` | `var(--text-lg)` | `var(--text-lg)` | Most important line of a row or card, in the body font |
| `--font-size-entry-heading` | `var(--text-lg)` | `var(--text-2xl)` | `var(--text-lg)` | `var(--text-lg)` | The same line in the heading font (announcement card, round name of the bracket), for the same reason |
| `--font-size-meta` | `var(--text-sm)` | `var(--text-sm)` | `var(--text-sm)` | `var(--text-sm)` | Meta lines, together with `--text-muted` |
| `--icon-stroke` | `1.75` | `2.5` | `2` | `2.25` | Stroke width of the Lucide icons |
| `--duration-fast` | `150ms` | `0ms` | `150ms` | `80ms` | Hover, focus, colour change |
| `--duration-normal` | `150ms` | `0ms` | `150ms` | `140ms` | Expanding, panel, toast |
| `--easing-standard` | `cubic-bezier(0.2, 0, 0, 1)` | `linear` | `cubic-bezier(0.2, 0, 0, 1)` | `cubic-bezier(0.2, 0, 0, 1)` | All transitions |
| `--scrollbar-color` | `#6c7086 #181825` | `auto` | `#8f783f #0f0d0a` | `#1f45c4 #101317` | Scrollbars |
| `--scrollbar-width` | `thin` | `auto` | `thin` | `auto` | Scrollbars |
| `--control-accent` | `#cba6f7` | `auto` | `auto` | `auto` | `accent-color` of checkboxes and radios |
| `--control-appearance` | `auto` | `none` | `none` | `none` | `appearance` of these elements: browser rendering or drawn from tokens |
| `--control-size` | `auto` | `var(--space-4)` | `var(--space-4)` | `var(--space-4)` | Their edge length |
| `--control-background` | `transparent` | `#292c21` | `#0f0d0a` | `#05070a` | Surface of the drawn control |
| `--control-label-checked` | `currentColor` | `var(--accent)` | `var(--accent)` | `var(--accent)` | Label of a checked element |
| `--control-checked-edge` | `var(--edge-sunken)` | `var(--accent)` | `var(--edge-sunken)` | `var(--edge-sunken)` | Border of a checked element |

With `prefers-reduced-motion: reduce`, `tokens.css` sets both durations to `0ms` in every skin, in skin previews too. Motion only shows changes of state (expanding, appearing), never decoration. Menus, panels and toasts fade in with `--duration-normal`, hover surfaces change with `--duration-fast` (both lists under “Motion” in `components.css`).

### Buttons

Only the primary button has its own tokens, all other buttons use the roles above (exception RTS, see “Cards”).

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Use |
| --- | --- | --- | --- | --- | --- |
| `--button-primary-background` | `var(--accent)` | `var(--accent)` | `#75150f` | `#1b2f9e` | Surface of the primary button |
| `--button-primary-text` | `var(--on-accent)` | `var(--on-accent)` | `#ffd75e` | `#ffd84a` | Its label (at least 4.5:1) |
| `--button-primary-edge` | `var(--accent)` | `var(--accent)` | `#e0bb62 #6e5020 #6e5020 #e0bb62` | `#6f8cff #0b1650 #0b1650 #6f8cff` | Its edge (four values possible) |

### Feature tokens

A feature gets its own skin tokens only if its form differs fundamentally between the skins and the roles above are not enough. They are defined with the feature.

| Token | Catppuccin Mocha | CS 1.6 | MMO | RTS | Use |
| --- | --- | --- | --- | --- | --- |
| `--files-progress-track` | `#181825` | `#3e4637` | `#0f0d0a` | `#05070a` | Track of the upload progress |
| `--files-progress-fill` | `#cba6f7` | `repeating-linear-gradient(90deg, #e9c987 0 10px, transparent 10px 13px)` | `linear-gradient(180deg, #ffe28a, #b8860b)` | `linear-gradient(180deg, #7fb2ff, #1b2f9e)` | Fill of the upload progress |
| `--files-progress-radius` | `999px` | `0` | `2px` | `0` | Corners of the progress bar |
| `--files-drop-background` | `rgb(203 166 247 / 0.12)` | `#292c21` | `#2a2210` | `#14224f` | Drop area while dragging |
| `--files-drop-edge` | `#cba6f7` | `#e9c987` | `#f2c94c` | `#fcd312` | Dashed edge of the drop area |
| `--file-archive` | `#fab387` | `#f0b878` | `#ffa862` | `#ffa56a` | Icon of the file tile: Archive (peach) |
| `--file-text` | `#89b4fa` | `#b8d0f0` | `#8cc4ff` | `#7fb2ff` | Icon of the file tile: Text (blue) |
| `--file-pdf` | `#f38ba8` | `#ffc4b3` | `#ff8a7a` | `#ff7b6e` | Icon of the file tile: PDF (red) |
| `--file-video` | `#a6e3a1` | `#b8d68a` | `#7ddf64` | `#5fd35a` | Icon of the file tile: Video (green) |
| `--file-image` | `#94e2d5` | `#a8e0d0` | `#6fdcc8` | `#5fd8d0` | Icon of the file tile: Image (teal) |
| `--file-program` | `#f9e2af` | `#f0d890` | `#f2c94c` | `#fcd312` | Icon of the file tile: Program (yellow) |

### Contrast

Text needs at least 4.5:1, the focus ring and single-colour field borders 3:1. The unit test checks these pairs for every skin:

- `--text-primary`, `--text-secondary`, `--text-muted`, `--accent`, `--link`, `--success`, `--warning` and `--danger` on `--surface-ground`, `--surface-content`, `--surface-raised`, `--surface-sunken` and `--surface-overlay`,
- `--text-primary` on `--surface-strong` and `--state-selected`, `--heading-color` (unless `currentColor`) on all these surfaces, `--on-accent` on `--accent`, `--button-primary-text` on `--button-primary-background`, `--avatar-text` on every avatar colour, `--group-<colour>-text` on `--group-<colour>-background`,
- `--focus` on all surfaces, `--line-input` on `--surface-content`, `--surface-raised`, `--surface-sunken` and `--surface-overlay`.

Only `--text-primary` stands on `--surface-strong`, muted text does not. Semi-transparent tokens (`*-subtle`, `--state-hover`) carry no text in a colour of its own except their base colour (such as `--danger` on `--danger-subtle`). The 3D edges of CS 1.6 are exempt from the 3:1 rule for field borders, because there the sunken edge sets the field apart.

## States

| State | Appearance |
| --- | --- |
| Hover | `--state-hover` over the surface, transition `--duration-fast`. Never change only the text colour. On touch devices (`hover: none`) no hover effects that carry information. For buttons by type see “Button hover”. |
| Focus | Ring `--focus-ring-width` in `--focus` with `--focus-ring-offset`, only on `:focus-visible`. Never remove it. In dense lists it sits inside (negative `outline-offset` through `calc(-1 * var(--focus-ring-width))`). |
| Selected / current | `--state-selected`, text `--text-primary` in `--weight-semibold`, plus `aria-current` or `aria-selected`. |
| Pressed / on | Buttons: `--surface-strong` (CS 1.6, MMO, RTS also `--edge-sunken`). Switches and segments: `--accent` fill with `--on-accent`, plus `aria-pressed`/`aria-checked`. |
| Disabled | `--text-disabled`, no hover, `cursor: not-allowed`, native `disabled`. Disabled actions explain why in a tooltip or help text. |
| Error | Field with a `--danger` border, the message below in `--danger` with an icon, connected through `aria-invalid` and `aria-describedby`. Errors of the whole form as a message above the actions. |
| Loading | Loading placeholders (see below), visible only after 300 ms so that fast answers do not flicker. Buttons with a running action keep their width and show “… ” in the text. |
| No permission | Its own empty state “You don't have the permission for that.” instead of an empty list. |

### Button hover

On hover the surface changes, never the size, and no button gets an additional frame or ring. This applies equally to buttons, icon buttons and links styled as buttons (`Button`, `IconButton`, `ButtonLink`, `IconLink`).

| Type | Hover |
| --- | --- |
| Primary | The whole button lights up (`filter: brightness(var(--hover-brightness))`), edge and setting stay. |
| Secondary | `--state-hover` over the surface. The button is a `--fill-subtle` surface. In RTS the plate glows in the middle instead. |
| Ghost, danger | `--state-hover` over the surface, their border stays as it is (none, or `--danger` in CS 1.6, MMO and RTS). |
| Disabled | No change. |

## Patterns

### Chat history

- Messages are rows over the whole width without bubbles, own ones included: avatar (`--space-10`) on the left, beside it name, time (“Today, 15:37”, older ones with the date) and the text. Names are in the text colour, those of admins in `--danger`, the colour of the “Admin” badge behind them.
- Further messages of one sender within 5 minutes have no avatar and name. Their time shows in the avatar column on hover and focus of the row.
- Hover and focus tint the row (`--state-hover`) and show a small floating toolbar with the actions at its upper right. On devices without hover a long press opens it, with the actions labelled.
- Dividers are a thin line: the day centred, “New messages” in `--danger` with its label on the right.
- Whoever reads further up gets a strip above the input, “3 new messages · Jump to end”.
- The input spans the width, its placeholder names the recipient (“Message to #General”, “Message to @Nickname”), and the send button is an icon inside it, in the accent once there is text.

### Sidebar

- Width `--width-sidebar` on `--surface-ground`, horizontal padding `--space-3`, gap of `--space-2` between groups.
- At the top the brand (tile of `--space-7` in `--accent` with the initial, `--radius-md`) with the LAN name (`--font-size-brand`, `--font-heading`, bold) and below it “The LAN portal” (`--text-xs`, `--text-muted`). To its right signed-in accounts have the bell (ghost icon button of `--space-8` with a counter badge in `.sidebar-actions`). It opens the notification panel as an overlay below the head of the bar. Details are in the product plan under “Benachrichtigungen im Einzelnen”.
- Main areas (home, chat, files) with an icon of `--icon-md` and text in `--text-md` and `--text-secondary`, row `--space-9` high, `--radius-md`. Unread count on the right in `--accent`, `--text-xs`, bold.
- Section heads (“Pages”, “Administration”) in `--text-xs`, `--weight-semibold`, `--text-muted`, `--space-4` of space above.
- Pages with subpages have an expand button (chevron, `aria-expanded`), and the subpages appear below, indented by `--space-6`. The page itself stays a link.
- The “Administration” section appears only for admins and contains its items directly.
- The current entry has `--accent-subtle`, text and icon in `--accent`, `--weight-semibold` and `aria-current="page"`.
- At the bottom the user box: avatar of `--space-7`, nickname in bold, name in `--text-muted`. It opens the user menu (My account, “Skin: …”, “Language: …”, Sign out) upwards. The skin and language entries expand their radio list inside the menu, the current one marked with a check; only one is open at a time. A skin applies at once and is saved; if that fails, the old one stays and an error toast says why. The sign-in page has a small globe button with the language code in its top right corner that opens the same list. Below it the app version, “Leetnet 0.9.0” (`--text-xs`, `--text-muted`). Only the entries above scroll.
- On low windows (such as 1366 × 768) only the entries scroll and the user box stays: in the administration the section “Administration” then scrolls below the main navigation. This is deliberate, because compacter rows would shrink the touch targets and a height media query would be a second layout rule.
- Signed out, the bar shows “Home” and “Sign in”. When narrow, the menu button and navigation are dropped, and the brand and “Sign in” stay in the top bar.
- Below `--breakpoint-narrow` the bar disappears, and a narrow top bar with menu button, LAN name and bell slides it in as an overlay from the left (`--surface-ground`, `--shadow-overlay`, Escape and a click outside close it, focus moves in and back).

### Content surface

- Sits next to the sidebar with `--content-inset` of space at the top, right and bottom, `--surface-content`, `--radius-xl`, `--shadow-raised` (CS 1.6: `--edge-raised` instead, without inset and radius), full remaining width and height.
- Views with columns (chat, files, groups) fill the surface and scroll per column. Reading and form views (page, announcement, lists, “My account”, status pages) scroll as a whole, limit their content to `--width-prose` and stand centred in the surface together with head and action (`.view`). Text and comments keep to at most 75 characters per line. The editor is centred too, but up to `--width-editor` wide, inside and outside the administration. The other administration views stay left-aligned. The file list keeps its table within `--width-wide`, so name and download stay together on QHD and ultrawide screens.
- Head of a view (`ViewHeader`): breadcrumbs (`--text-sm`, `--text-muted`, separator “/”) only where there is a parent place, below them the page title in `--font-size-page-title`, bold, with an optional counter (`--text-md`, `--text-muted`) or badge, and on the right at most one primary action with at most one secondary action before it (“Import” before “Create participant”). The only exception is the announcement: there its toolbar stands on the right with two icon buttons with tooltips (“Edit” as well as “Take off the home page” or “Publish again”), no “Actions” menu. Below it, where applicable, details about the content (author, date). The padding of the view is `--space-5` vertically, `--space-7` horizontally. An editor has only this head, no box with a heading of its own.
- Below `--breakpoint-narrow` the distance to the window edge and the radius are dropped, and the surface begins below the narrow top bar.
- Links to views of the app use `AppLink` (also through `ButtonLink` and `IconLink`) and switch without reloading, so that uploads and the live connection stay. Downloads, signing out, signing in after the session has ended and the ways out of the server error page are real page loads. A view with unsaved input registers with `useLeaveGuard` and asks itself before it is left.

### End of session

- If the session ends while a page is open (expired, signed out, account deactivated), an error message with the link “Sign in” stands at the bottom right in the toast area (`SignedOutToast`). It cannot be closed and applies to every view. The link is a real page load and leads back to the current view. The connection line in the chat remains next to it. While the message stands, the content surface keeps `--space-24` free at the bottom so that it covers neither inputs nor the end of the page.

### Lists with a detail panel

- Rows: height at least `--space-11`, padding `--space-2`/`--space-3`, gap `--space-3`. Avatar or icon tile on the left, name in `--weight-semibold`, secondary details in `--text-muted`. No dividing line between rows: `--radius-md` with hover `--state-hover`.
- The whole row is a link or button, and the selection is in the address (`?id=…`) so that reloading and going back work. The chosen row has `--state-selected` and `aria-current="true"`.
- Filter bar above the list: search field (`--space-8` high, `--surface-sunken`) and filter buttons as ghost buttons with a dropdown, labelled with the choice (“Status: All”).
- The detail panel stands on the right with `--width-detail-panel`, a `--line-subtle` dividing line on the left, padding `--space-5`. Head: large avatar (`--space-14`), title in `--font-size-column-title`, status as a dot plus text, close button at the top right. Below it the properties as a description list (terms in `--text-muted` in a narrow first column, values next to them), groups as chips, actions stacked at the lower end, the danger action last.
- Below `--breakpoint-narrow` the selection opens the panel as its own view with “Back” in place of the list.
- On opening, focus moves to the title of the panel, on closing back to the row. Without a selection the list takes the whole width. List and panel fill the content surface and each scroll within themselves.
- Memberships in the panel are chips with a remove button (only where allowed), followed by a ghost button with a menu for adding.

### Tables

- Only for data with several comparable columns (permission matrix, page list). Head in `--text-xs`, `--weight-semibold`, `--text-muted`, with a `--line-subtle` below it. No lines between the rows.
- The actions of a row are in a row menu (icon button “Actions” with a dropdown), not in a row of buttons. Every entry has an icon, and “Delete” stands last in `--danger`.
- The menu button has no frame. With a pointer that hovers it is visible while the row has the pointer or the focus (or the menu is open), on touch devices always. This holds for rows of `.data-table` and for list rows with actions (`ListRow` `actions`, `.list-row-item`).
- A frequent action may stand in the row itself as a quiet icon button that is always visible, such as “Download” in the file list.
- A list of files shows before each name a tile (`FileTypeTile`, `--space-8`, `--radius-sm`, `--surface-sunken`) with the icon and colour of its kind: archive, text, PDF, video, image, program, otherwise a neutral file (`src/domain/file-kind.ts`). Rows of the file list are 52 px high and light up on hover.
- Below `--breakpoint-narrow` every row becomes a card with labelled values, and the row menu stays reachable.

### Forms

- Label above the field (`--text-sm`, `--weight-semibold`), help text and error message below (`--text-sm`). Required fields are the rule, optional ones carry “(optional)”.
- Fields `--space-9` high, `--surface-sunken`, border `--line-input` or `--edge-sunken`, `--radius-md`, padding `--space-3`.
- The search field of a list column (chats, people, files) is the `SearchField` component: magnifying glass inside the field, `--space-8` high, the label doubling as the placeholder.
- One primary action per form, at the bottom right or below the last field, cancel as a ghost button to its left. The result of saving appears as a message in the form or as a toast, never only as a change of colour.

### Checkboxes and radios

- Always native `input type="checkbox"` or `radio`. The appearance comes only from `shell.css` and the `--control-*` tokens, and features do not style them themselves (at most their size). Semantics and keyboard operation remain those of the browser.
- Catppuccin Mocha shows the browser's elements in `--control-accent`.
- CS 1.6 draws both alike, modelled on the radios in the game: a small round, dark sunken knob (`--control-background`, edge `--edge-sunken`), checked with a golden yellow dot (`--accent`) in the middle and a golden rim (`--control-checked-edge`), so a set right stands out on the olive surface. This is the one exception to the square shapes of the skin.
- A visible label wraps its element (`label`) and is shown in `--control-label-checked` when checked. If the element stands directly in the `label`, both are centred with `--space-1` between them.
- Below `--breakpoint-narrow` the `label` of a checkbox or radio is at least `--space-11` wide and high, and the drawn element keeps its size. One without visible text is wrapped in an empty `label` for this.
- Focus ring as everywhere. Disabled: without the dark surface, border and dot in `--text-disabled`.
- MMO and RTS draw them from the same tokens: checkboxes square with a golden square, radios round with a golden dot.
- For on/off settings that take effect immediately, the switch (`Switch`) remains the component.

### Groups

- Wherever a group is named, it is the `GroupChip` component (in a `Chips` list) or `GroupTag` (on its own, such as in a table head or a list row) in its colour. Colour is never the only carrier of the information: the name always stands with it. In selection lists and menus the group stays plain text.
- The colour is chosen with `ColorSwatches`: native radios, one each with a colour sample and colour name. When creating, the choice applies on saving, in the group detail immediately.

### Names of people

- Wherever a person is named, their name is the `PersonLink` component to the profile. An avatar next to it leads there too, without a tab stop of its own (`avatarOnly`).
- The name looks like the text around it and is underlined on hover. On devices without hover (`hover: none`) it is permanently and discreetly underlined in `--line-input`.
- Below `--breakpoint-narrow` the hit area extends beyond the text to at least `--space-11` in height without shifting the layout.

### Tournaments in the schedule

- For each day, the tournaments stand above the organisers' schedule under the heading “Tournaments” as tiles next to each other that wrap (below each other when narrow): `--surface-raised` with `--edge-raised`, `--radius-md`. A tile names the title with a trophy icon, the times of the day and the place. The whole tile opens the tournament. Running times carry “Running”, past ones are muted.

### Cards

- For separate forms and details of a view (“My account”, sign in, status pages), not as a frame around a whole reading or editor view and never inside each other.
- `Card` component: `--surface-raised` with the edge `--edge-raised` (transparent in the default skin), `--radius-lg`, padding `--space-5`, title in `--font-size-section-title` and `--font-heading`. CS 1.6 puts its square sign in `--accent` before the title. MMO frames cards, dialogs, menus, toasts and panels twice and sets golden fittings into the corners of cards and dialogs. RTS frames the same surfaces in iron with a dark joint, sets rivets into the corners of cards and dialogs and shows the current navigation entry as a blue plate with gold lettering. In RTS secondary buttons are such plates too (tokens of the primary button) in a dark iron setting: the primary one glows in the middle, the others only on hover. Ghost, danger and disabled buttons stay as in the other skins. Select fields are the same plates (invalid ones keep the red border, disabled ones remain fields), tabs are small plates whose current one is pressed in and has a golden border. MMO and RTS write headings in gold with a dark shadow through `--heading-color`. Digits in headings come from Inter in MMO and RTS, because the “1” of Marcellus and Cinzel looks like an “I”.
- Messages in cards show their kind through icon and text colour (CS 1.6, MMO and RTS also through the border), without a tinted surface (as in dialogs).

### Home page

- Head: the date (`--text-sm`, `--text-muted`) above the page title “Welcome back, <nickname>” (`ViewHeader` `eyebrow`). The LAN name stays in the sidebar.
- Strip “Now” and “Up next”: two equally wide link cards (`--surface-raised`, `--radius-lg`), one below the other when narrow. “Now” has a dot in `--success` with a ring in `--success-subtle`, “Up next” the time in `--text-xl`, `--font-heading`, `--accent`. Above the title a small label in capitals (`--text-xs`, semibold). Without content a card is left out, without both the strip.
- Highlighted card for what concerns only the signed-in account (“Your game”): `--accent-subtle` without an edge, trophy and label in `--accent`, the next action as the primary button. At most one per view.
- Announcements as cards, also on “Announcements”: an unread one has a dot in `--accent` (with the accessible name “New”) before the title. Group chips only for a restricted one (“Only Staff” for a single group), none for everyone. Author with a small avatar.
- Section heads keep their actions in one line: the link to the full view is a ghost button “All” (accessible name with the area), further actions are icon buttons with a tooltip.
- Order: “Your game” stands at the top of the right column and, when narrow, above the announcements.
- Programme of the day: one card with a row per item, the start time in a column of its own (`tabular-nums`, semibold) instead of an icon tile, a small trophy behind the title of a tournament, “Running” on the right.

### Dialogs

- For confirmations and short input, not for detail views. Width `--width-dialog-sm` (confirmation) or `--width-dialog-md` (form), `--surface-overlay` with the edge `--edge-overlay`, `--radius-xl`, `--shadow-overlay`, background `--backdrop`.
- Title in `--font-size-dialog-title`, focus on opening on the first field or the safe action, focus stays in the dialog, Escape closes, afterwards focus returns to the trigger.
- Dangerous actions name the object (“Delete account “LKoch””) and use the danger variant of the button. Permanent deletion from the administration or the file storage says “Delete for good” on the button.
- Actions are right-aligned (`.dialog-actions`): “Cancel”, “Close” or the safe action first, the main or danger action to its right. This order applies in the document too, so that focus and keyboard reach the safe action first.
- Below `--breakpoint-compact` the dialog fills the width except for a margin of `--space-2`.
- Editing conflicts (someone else saved first) use `VersionConflictDialog`: the title names who and when, “Load newer version” is the safe action with the focus, “Save my version anyway” the danger action. For long texts it is the wide dialog with both versions side by side, stacked below `--breakpoint-narrow`. Forms without a long text as their subject (a programme item, the round times, a tournament, the projector settings) ask without the comparison. In a dialog, `KeptInput` stays inside that dialog. After loading, the own input stays in `KeptInput` above the form, read-only with copy and hide, as a card. The columns of the dialog lie on `--surface-sunken`, because `--fill-subtle` disappears on the dialog in some skins.

### Print view

- What is meant for printing (access slips after the account import) is a block of its own directly in the `body` that only `@media print` shows. Everything else, the sidebar too, is hidden then.
- Printing is the same in every skin: `--print-ink` on `--print-paper` (black on white), without textures and shadows. A coherent section (a slip) does not break across two pages.

### Empty states

- Centred in the surface: icon of `--icon-md` in `--accent` on a round tile of `--space-12` in `--accent-subtle` (errors: `--danger` on `--danger-subtle`), a bold title on the main views, one sentence in `--text-md` (what appears here), below it the matching action where applicable. Compact ones in cards and lists carry the bare icon.
- Three cases are distinguishable: empty (“No files in “Patches” yet.” with “Upload” if allowed), no permission (“You don't have the permission for that.”), error (“Loading failed.” with “Try again”).
- A fourth case “done” says that nothing is left open (notification panel: “All caught up”), with a check mark, also when compact. Below a title the sentence is in `--text-muted`.

### Code

- Inline code is a filled area (`--surface-sunken`, `--radius-sm`) followed by a ghost icon button to copy it (`--space-6`, on touch devices the area to hit is `--space-11`). Code blocks carry the button at the top right. Both come from `InlineCode` and `CodeBlock` ([component](../src/ui/components/copyable-code.tsx)). Code inside a link has no button.
- After copying, the icon becomes a check mark in `--success` and “Copied” shows for two seconds. If the browser allows no copying, a toast says how to copy by hand.

### Loading placeholders

- Skeleton rows in the shape and size of the later content, surface `--surface-raised`, `--radius-sm`, without text.
- They pulse with an animation based on `--duration-normal`, only without `prefers-reduced-motion`. In the CS 1.6 skin they stand still.
- The area carries `aria-busy="true"`, and a visually hidden “Loading …” informs screen readers.

### Tournament bracket

- One column of width `--width-match` per round with the round name as its heading and the start time below, for screen readers a heading with the list of its matches. Columns stand `--space-6` apart, each match centred between the two that lead to it. Byes leave their place empty. The match for third place stands below the final.
- A match is a surface in `--surface-raised` with `--edge-raised`: at the top the match number and the state as a dot plus text, below it the two participants with the score. The winner is bold and carries a check mark, the loser stands in `--text-muted`, one's own side carries “You”. Open places name their origin (“Winner of match 5”) in `--text-muted`.
- Connecting lines in `--line-input`.
- If the bracket does not fit, it scrolls in its own area, never the page. On opening, the current round is visible.
- A click on a match opens it as in “Lists with a detail panel” (selection in the address: `?match=…`), the selection with `--state-selected` and a border in `--accent` (in Catppuccin Mocha `--state-selected` is as light as the match surface). On opening, the bracket scrolls to the chosen match. The tab is as wide as the editor (`--width-editor`).
- Below `--breakpoint-narrow` the bracket shows one round at a time, chosen with a segmented control (with a select field from four rounds on) and preset to the current one. Below every match it says where it leads (“Winner to the final”). There are no lines.
- States of a match: “Waiting” and “Finished” neutral, “Ready to play” `success`, “Reported” `warning`, “Disputed” `danger`.
- “Your match”: whoever takes part sees a raised bar above the bracket (`--surface-raised`, `--edge-raised`, `--radius-lg`) with the next step and at most one button. It is primary when an action of one's own is due and no match is open. If one's own match is open in the detail panel, the bar is dropped.
- When disputed results wait for the tournament officials, a `Notice` stands for them below the head on every tab with the link “2 results are waiting for you”, which opens the first one.
- A match decided without play is “Finished”, and the winner carries “Walkover” instead of a score. Whoever has dropped out carries “Dropped out” in the bracket, and a `warning` dot with the same text in the participant and team list and in the detail panel. A place nobody will come to any more says “No participant”.
- The tournament officials correct in the detail panel with “Correct result” (never primary). Dropping out and taking it back are in the row menu of the participant or team. If another match loses its report or result through this, and on every taking back, a dialog names beforehand who advances and which matches are cleared, for each match its number, round, opponents and score. Its button is `danger` if something is deleted.

### Tournament table

- Tab “Table” (round robin) or “Groups”: for each group a heading, for groups the sentence on who advances, the table and below it the matchdays with their start time. “Your match” and the detail panel behave as in the tournament bracket. The tab is as wide as the editor (`--width-editor`).
- Columns: rank, participant or team, matches, wins, draws, losses, difference, points. Numbers are right-aligned with tabular figures. Short headings (“P”, “Pts.”) have the full name for screen readers. One's own row is backed with `--state-selected` and carries “You”. Those who have dropped out stand at the bottom with a `warning` dot.
- Below `--breakpoint-narrow` it remains a table: wins, draws and losses are dropped. This is a deliberate exception to “tables as cards”, because a ranking cannot be compared otherwise.
- A match is a list row with number, both opponents, score (otherwise “vs”, “walkover”) and state. The winner is bold.
- Before the knockout stage starts, the tournament bracket shows the pairings with their origin (“1st in group A”). The tournament officials start it with the primary action “Start knockout stage” in the head as soon as all group matches have a result.

### Leaderboard

- Tab “Leaderboard”, as wide as the editor (`--width-editor`): “Your match”, the leaderboard and below it all attempts, each with a heading. There is no detail panel.
- The leaderboard is a tournament table with rank, participant or team, attempts and best value. Without a valid attempt it shows “–”. All columns stay below `--breakpoint-narrow` too.
- An attempt is a list row with participant, value, who reported it and when, and the state as a dot plus text (“Open” `warning`, “Valid” `success`, “Rejected” `danger`). Open ones stand at the top. The tournament officials have “Confirm” and “Reject” on open ones, and “Reject” in the row menu on valid ones. Rejecting asks first.
- Reporting (“Report attempt” in “Your match”, primary) and entering (“Enter attempt” above the list) happen in a dialog.
- The tournament officials finish with “Close leaderboard” in the head and open again with “Reopen”, neither primary. Open attempts count in the `Notice` “… are waiting for you”.
- Whoever has not registered yet sees the way “Go to registration” in “Your match”.

### Projector view

`/screen` has no sidebar and no header of an app view. A slim head line carries the logo, the LAN name and the clock, and below it one `ScreenSlide` fills the window on `--surface-content`. A slide has a quiet kind label (“Schedule”, “Announcement”) and one or two `ScreenEntry` blocks, side by side when there are two (below `--breakpoint-narrow` one above the other). Several running items are listed one below the other in `--font-size-screen-heading`, at most three and the rest as a count. A block holds an overline in `--accent` (“Now”, “Up next · in 20 min”), a heading in `--font-size-screen-title`, a line of details and, for announcements, plain text of at most 400 characters. All sizes follow the window through `--screen-unit`, so 1080p and 4K look alike and read from about 8 m. A longer text (the chosen page) sits in a `ScreenDocument` in `--font-size-screen-text` without links or copy buttons; what does not fit is cut and a line says so. Slides change every 15 s (adjustable) with a fade of `--duration-normal`. “Back to Leetnet” and “Full screen” sit at the lower right and disappear together with the pointer after 3 s without input. Toasts and sounds of the signed-in account are off here.

The slide “The LAN in numbers” uses `ScreenTiles`: one column per total (two columns below `--breakpoint-narrow`), centred, the number in `--font-size-screen-title`, body font, semibold, with tabular figures (a figure is not a heading), the word below and, for files, the total size as a detail line. A `ScreenBar` under the slides repeats online, messages and participants in `--font-size-screen-meta`, left-aligned. Below `--breakpoint-narrow` the controls take their own line under it. A switched-off area has neither tile nor bar entry, a zero is shown.

The slide of a running tournament has the label “Tournament · stage”, the title of the tournament in one line in `--font-size-screen-heading` and a board in `--font-size-screen-meta` with half the padding. `ScreenTree` has one column per round, each match on `--surface-sunken` between the two that lead to it, the match for third place below the final. A round of more than four matches is shown alone with `ScreenMatches` in four columns. `ScreenTables` puts the tables side by side (two, or four with four and more groups) with tabular figures and every other row on `--surface-sunken`. Below `--breakpoint-narrow` rounds, matches and tables stack in one column that scrolls.

## Tokens in code

- Stylesheets in `src/` use only `var(--…)` for colours and pixel sizes. Literal values appear only in `tokens.css` and in the token block of a skin. `em`, `rem`, `%`, `fr`, `vh`/`vw`, unitless numbers and `0` are allowed when they are relative (such as `1.5` as a line height, `1fr` as a column).
- A feature file may define custom properties of its own only as a reference (`--row-gap: var(--space-3)`), not with literal values.
- `npm run check:styles` ([check](../scripts/check-styles.mjs), part of `npm run check`) reports violations with file, line and rule: `no-color-literal`, `no-px-literal`, `no-token-outside-token-file`, `media-breakpoint`, `frame-token` (a border takes its colour only from `--edge-*`, `--line-*`, `*-edge`, a state colour or `--accent`, never from a surface or fill token), `duration-token` (transitions and animations take times only from `--duration-*` and `--skeleton-delay`, `0` and `1ms` stay allowed), `file-icon-mapping` (file kind icons only through `FileTypeTile`) and `row-actions-component` (the “more” button of a row only through `RowMenu`). There are no exceptions.
- A new pattern is created in the same step as a component, a gallery entry, a rule in `design-checklist.md` and, where it can be checked, a rule in `check-styles.mjs` with a negative test in `tests/harness.test.mjs`.
- Inline styles in TSX exist only for computed positions (tooltip, menu placement).
- Spacing and sizes that are not on the scale are no reason for a new token: round to the next step.
