# Design system: Signal

The studio's interface, as redesigned in December 2026. Tokens live in
`apps/web/app/globals.css`; primitives live in `apps/web/components/ui.tsx`,
icons in `apps/web/components/icons.tsx` and the app frame in
`apps/web/components/nav.tsx`. Pages compose these; they do not define colours.

No Figma file backs this system: the connected Figma seat is view-only, so the
decisions are recorded here instead.

## The idea

The studio does one unusual thing: it writes nothing that its source does not
say, and posts nothing that a person has not approved. The design makes that
visible:

- **A dark ink frame** (sidebar, review queue) holds a calm, cool-grey workspace.
- **Whose words these are** is always shown by colour:
  - neutral slate for **your source**,
  - **indigo** for anything the **AI wrote** (chip with a sparkle and the model name, and an indigo rail on drafts),
  - **teal** for what **you approved** (rail, check, Typefully status).
- **Drafts are shown as they will read** on LinkedIn or X, not as text boxes.

The bold element is the review queue on the overview. Everything else is quiet.

## Colour

| Token | Hex | Use |
| --- | --- | --- |
| `shell` | `#0c1a24` | Sidebar, review queue, avatars |
| `canvas` | `#eef2f3` | Page background |
| `surface` / `raised` / `sunken` | `#ffffff` / `#f7f9fa` / `#e6ecee` | Cards, hover and header rows, tracks |
| `ink` / `muted` / `subtle` | `#0f1f29` / `#4d5f6a` / `#74858f` | Text, in three levels |
| `accent` | `#0b7d72` | Primary actions, approved state, focus |
| `accent-bright` | `#3fc4b4` | Accent on the dark shell only |
| `ai` | `#4b4fc4` | AI-written content only, never actions |
| `success`, `warning`, `danger`, `info` | see CSS | Status, each with a `-soft` background |
| `linkedin`, `x-black` | `#0a66c2`, `#0f1419` | Platform marks only |

Rules: one primary action per view. Indigo is never a button. Platform colours
identify a destination and never style an action. Body text on `canvas` and
`surface` meets WCAG AA; `subtle` (4.6:1 on the canvas) is for metadata and icons.

## Type

Geist (UI) and Geist Mono, self-hosted from `app/fonts` (SIL OFL) through
`next/font/local`, so builds need no network.

| Role | Size / weight |
| --- | --- |
| Page title | 28 px / 600, tracking −0.025em |
| Queue headline | 24 px / 600 |
| Card title | 15 px / 600 |
| Body | 14–15 px / 400, line height 1.55–1.6 for post previews |
| Labels, metadata | 13 px / 500 and 400 |
| Badges, counters | 12 px / 500, tabular figures for numbers |

No all-caps labels. Metadata items are spaced apart, not joined with separators.

## Shape and depth

Radii step down with size: `panel` 16 px (review queue, summary panels),
`card` 12 px, `control` 8 px; badges are pills. Two shadows only: `card` (a
hairline lift) and `raised` (for panels that float or stick). Borders use `line`;
inputs use `line-strong`.

## Components (`components/ui.tsx`)

`Button` and `ButtonLink` (primary, secondary, ghost, danger, inverse; sm and
md; optional icon), `Card`, `CardHeader` (optional icon), `PageHeader` (back
link, leading tile, actions), `IconTile`, `SourceTile`, `PlatformBadge`,
`Badge` (with status dot), `AiChip`, `Alert` (with icon), `Field` (optional
marker, error with icon), `Input`, `Textarea`, `Select` (custom chevron),
`FilterBar`, `SearchInput`, `EmptyState` (icon and action), `Detail`, `Meta`,
and `buttonClass()` for links that must look like buttons.

Icons are Lucide (ISC) path data vendored in `icons.tsx`, 16–18 px, 1.75 stroke.
Add one by copying its node from `lucide-static`'s `icon-nodes.json`.

## Layout

- Wide screens (1024 px and up): a 248 px sidebar and a content column of at most 1216 px.
- Detail pages: content on the left, a 304–336 px side column that sticks while scrolling.
- Small screens: an ink top bar with a menu button that opens the sidebar as a drawer
  (Escape or the backdrop closes it). Side columns stack under the content; the overview
  reorders its panels so the review queue and pipeline come first.

## Motion

Only state feedback moves: colour transitions on hover, a 1 px press on buttons, a
spinner while something runs, a pulse on loading placeholders. Everything is cut to
zero under `prefers-reduced-motion`.

## Honesty rules

- Never show a metric that the API does not return. Scheduling and connected-account
  counts were removed from the overview because those features are not built.
- No screens for features without a backend (calendar, analytics, account connections,
  AI settings). They arrive with roadmap phases 5 and 6.
