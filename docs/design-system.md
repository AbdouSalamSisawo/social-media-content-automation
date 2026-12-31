# Design system: Lime

The studio's interface, as redesigned at the end of December 2026. It replaced
the earlier dark-sidebar "Signal" design. The visual direction (light canvas,
lime glow, black pill buttons) took its cue from the Axnix Framer template; no
template assets, copy or images were used.

Tokens live in `apps/web/app/globals.css`. Primitives live in
`apps/web/components/ui.tsx`, icons in `apps/web/components/icons.tsx`, the
logo in `apps/web/components/brand.tsx` and the app frame in
`apps/web/components/nav.tsx`. Pages compose these and do not define colours.

## The idea

The studio writes nothing its source does not say and posts nothing a person
has not approved. The design keeps the workspace light and quiet, and saves
colour for the few things that matter:

- **Lime marks what is ready or approved**: the approved rail on a draft, length
  counters within the limit, the Typefully "Synced" pill, the Approve button.
- **Indigo marks what the AI wrote**: the model chip and the rail on unreviewed drafts.
- **Black pills are actions.** One primary black button per view.
- **Drafts are shown as they will read** on LinkedIn or X. An X thread is a stack
  of post cards, each with its own length counter.

The one dark element is the review queue on the overview, lit by a lime glow.

## Colour

| Token | Hex | Use |
| --- | --- | --- |
| `canvas` | `#f4f4f5` | Page background |
| `surface` / `raised` / `sunken` | `#ffffff` / `#fafafa` / `#efeff0` | Cards, inset rows, tracks |
| `line` / `line-strong` | `#ebebeb` / `#dcdcde` | Borders; inputs use the stronger line |
| `ink` / `muted` / `subtle` | `#111111` / `#5f6570` / `#6b7280` | Text in three levels; primary buttons |
| `lime` / `lime-deep` / `lime-soft` | `#6ae619` / `#38a100` / `#dff8c8` | Glow, approved state, focus ring |
| `accent` / `accent-strong` / `accent-soft` | `#2b7a0b` / `#1f5c06` / `#effbe5` | Green text and links on light backgrounds |
| `shell` | `#111111` | The dark review queue |
| `ai` | `#4b4fc4` | AI-written content only, never actions |
| `success`, `warning`, `danger`, `info` | see CSS | Status, each with a `-soft` background |
| `linkedin`, `x-black` | `#0a66c2`, `#0f1419` | Platform marks only |

Contrast rules:

- Lime is a fill or a glow; text on it is always `ink` (11.6:1). Green text uses
  `accent` (5.4:1 on white).
- `muted` is 5.3:1 on the canvas. Grey `#6b7280` fails AA there, so it is kept
  for icons and metadata on white.
- Indigo is never a button. Platform colours never style an action.

`glow-lime` and `glow-lime-faint` are CSS utilities: two radial gradients from
the top right, for the sign-in hero, the app background and the Create aside.

## Type

Geist and Geist Mono, self-hosted from `app/fonts` (SIL OFL) through
`next/font/local`, so builds need no network.

| Role | Size / weight |
| --- | --- |
| Hero (sign-in, 404) | 44–64 px / 600, tracking −0.045em |
| Page title | 32–38 px / 600, tracking −0.04em |
| Card title | 15 px / 600 |
| Body | 14–15 px / 400, line height 1.6–1.7 for post previews |
| Labels, metadata | 13 px / 500 and 400 |
| Badges, counters | 12 px / 500, tabular figures for numbers |

Each page title sits under an `Eyebrow`: a white pill with a lime dot. No
all-caps labels.

## Shape and depth

- Buttons, nav items, badges, filter bars, tabs and counters are pills (`rounded-full`).
- Radii: `panel` 28 px (draft cards, review queue), `card` 20 px, `control` 12 px.
- Two shadows: `card`, a soft lift, and `raised`, for menus and sticky panels.
- Focus: an ink outline, plus a lime ring (`shadow-focus`) on fields.

## Components (`components/ui.tsx`)

- **Buttons:** `Button` and `ButtonLink`, with primary (black), secondary,
  ghost, danger, inverse and lime variants in sm, md and lg sizes.
  `buttonClass()` is for links that must look like buttons.
- **Layout:** `Card`, `CardHeader`, `PageHeader` (eyebrow, back pill, leading
  tile, action), `Stat`, `Sparkline`.
- **Badges and chips:** `Eyebrow`, `Badge` (with tone dot), `AiChip`,
  `PlatformBadge`, `PlatformChip`, `IconTile`, `SourceTile`.
- **Filtering:** `SegmentedLinks` (pill tabs that are links, so filters live in
  the URL), `FilterBar`, `SearchInput`.
- **Forms:** `Field`, `Input`, `Textarea`, `Select`.
- **Feedback:** `Alert`, `EmptyState`, `Detail`, `Meta`.

A `Stat` is a key number in a bento card. A `Sparkline` draws a lime area
chart, and returns nothing when every value is zero.

Icons are Lucide (ISC) path data vendored in `icons.tsx`, 16–18 px, 1.75 stroke.

## Layout

- A floating top bar: the wordmark on the left, a pill nav in the centre whose
  active item is black, and a user menu on the right. The content column is at
  most 1248 px wide.
- Small screens: the nav moves into a drawer that slides in from the right.
  Escape or the backdrop closes it.
- Detail pages: content on the left and a side column that sticks while scrolling.
- The overview leads with four KPI cards, then the dark review queue. On
  tablets, studio setup and activity sit side by side.
- Phones: KPI cards use less padding, review queue titles wrap to two lines,
  and long page titles start smaller.

## Landing page (`app/(marketing)`, `components/landing/`)

The public page at `/` uses the same tokens and components as the workspace,
so what a visitor sees is what they will use. Sections, in order: hero with a
real screenshot in a browser frame, inputs and outputs, the problem and the
approach, four workflow steps, features (a sticky heading beside stacked
cards, each on a `panel-lime` wash), principles (a dark bento card for
grounding), platform limits, FAQ, a lime closing band and the footer.

- Screenshots in `public/landing/` are real captures from a demo workspace at
  2x, served through `next/image`. Small floating cards over them are real
  studio components (`PlatformBadge`, `Badge`, `AiChip`), not drawings.
- Sections alternate canvas and white backgrounds instead of using dividers.
- The landing page is indexable; the sign-in page and workspace stay noindex.
- Routing rules live in `lib/routes.ts`: `/`, `/login`, SEO files and
  `/landing/` are public; a session cookie on `/` redirects to `/overview`.

## Motion

Only state feedback moves: colour transitions on hover, a slight lift on cards,
a pulsing lime dot while a page auto-refreshes, a spinner while something runs.
The landing page adds two entrances: `.rise` once on load for the hero, and
`.reveal` as sections scroll in, where the browser supports scroll timelines
(elsewhere they simply appear).
Everything is cut to zero under `prefers-reduced-motion`.

## Honesty rules

- Never show a metric the API does not return. The overview shows "Drafts
  written" rather than an approved count, because the overview API has none.
- Sparklines are drawn only from real timestamps (sources added per day).
- No screens for features without a backend, such as a calendar, analytics or
  account connections.
- The landing page shows only what works today, with the real limits. It
  says plainly that the studio does not post, schedule or show analytics, and
  has no customer counts, testimonials, logos or pricing.
- The sign-in page shows a real screenshot of draft review, not invented data.
