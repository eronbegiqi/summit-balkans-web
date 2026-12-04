# Admin rebuild on Kumo — design (pass 1)

Date: 2026-12-04 · Branch: `claude/admin-departures-tours-ui-60203a`

## Why

The admin list pages (Departures, Tours) are bare tables: no search, filters,
sorting or pagination, so finding a departure or tour gets slower as the
catalogue grows. Styling is hand-rolled per page (hex colours inline, text
arrows like `Edit →` instead of icons). The owner wants the admin rebuilt on
Cloudflare's Kumo design system, following good design practice, with one icon
library throughout.

## Goals (this pass)

1. Site on **Tailwind CSS v4**, with Kumo's Tailwind build wired in.
2. **Kumo** (`@cloudflare/kumo`) as the admin component library; brand colour
   set to Summit Balkans green `#2e8a57` via Kumo's `--color-kumo-brand` token.
3. **Phosphor** (`@phosphor-icons/react`, Kumo's required icon set) as the only
   icon library in the admin. Every `lucide-react` import under
   `app/(admin)`, `app/(admin-auth)` and `components/admin` is replaced, and
   text glyphs used as icons (`→`, `←`, `★` in buttons/links) become icons.
4. New **admin shell** on Kumo: sidebar, top bar, offline banner.
5. **Departures** and **Tours** list pages rebuilt with search, filters,
   sortable columns, pagination, page-size choice, result count, clear-filters,
   and a usable mobile layout. Filter/sort/page state lives in the URL.
6. **Dashboard** rebuilt on Kumo components (stat cards, lists). Its charts
   stay on Recharts, restyled to match.

## Non-goals

- Restyling every other admin page onto Kumo (bookings, inquiries, blog,
  gear…) — that is pass 2, one section at a time. In pass 1 they only get the
  icon swap and keep working under Tailwind v4.
- Dark mode for the admin (Kumo supports it; not asked for).
- Changing any public-site design. The Tailwind upgrade must leave the public
  site looking the same.
- Moving pagination/filtering into SQL.

## Anti-goals (failure even if it "works")

- Any visible change or breakage on the public website.
- Admin pages that crash or go blank when the DB is offline — the
  `cachedQuery` snapshot behaviour must keep working.
- Two icon libraries in the admin.

## Constraints found

- Kumo requires Tailwind v4 (`@source` + `@import "@cloudflare/kumo/styles"`
  before `@import "tailwindcss"`). Site is on v3.4 with a JS config,
  `@tailwindcss/typography`, a custom `addBase` plugin and 18 `@apply` uses.
- Kumo peer-depends on zod v4 (site uses zod 3, only Kumo's AI schemas need it)
  and ECharts (only its chart components). Neither is used here.
- Admin data comes through `cachedQuery`; lists are small (tens of tours,
  hundreds of departures at most).

## Approaches considered

1. **Upgrade site to Tailwind v4, use Kumo's Tailwind build** — chosen by the
   owner. One styling system, Kumo's supported setup; cost is a careful
   upgrade and visual check of the public site.
2. Keep v3, load Kumo's standalone CSS in the admin only — rejected: v3's
   unlayered preflight overrides Kumo's layered styles; fragile.
3. Imitate Kumo's look with current Tailwind — rejected: not Kumo.

## Design

### Tailwind v4 upgrade
- Run the official `@tailwindcss/upgrade` tool, then review its diff by hand.
- Theme moves into CSS (`@theme`) in `styles/globals.css`; typography via
  `@plugin "@tailwindcss/typography"`; PostCSS uses `@tailwindcss/postcss`.
- Kumo lines added in the required order. Kumo's tokens are namespaced
  (`kumo-*`), so they don't collide with the site's `brand`, `ink`, `bone`.
- Check the public home, a tour page, Peaks of the Balkans, blog post and
  booking flow in the browser before/after.

### Dependencies
- Add `@cloudflare/kumo`, `@phosphor-icons/react`, `tailwindcss@4`,
  `@tailwindcss/postcss`. Peer mismatch (zod/echarts) handled with npm
  `overrides`/`legacy-peer-deps` scoped in `.npmrc` only if install requires it.
- `lucide-react` stays installed only if the public site still uses it.

### Admin shell
- Kumo `Sidebar` with the existing nav groups and badges, Phosphor icons,
  collapsible on mobile; top bar with breadcrumbs; offline notice as a Kumo
  `Banner`.

### Shared list toolkit (`components/admin/list/`)
- A client `AdminDataTable` on `@tanstack/react-table` (already installed)
  rendered with Kumo `Table`: sortable headers, row actions via
  `DropdownMenu`, Kumo `Pagination`, page size 10/25/50, result count, Kumo
  `Empty` for no results.
- A filter bar: search `Input`, Kumo `Select`s, clear-filters button.
- State synced to the URL search params (`?q=&status=&sort=&page=&size=`),
  so refresh, back and shared links keep the view.
- Server page fetches the full cached list and passes it down; filtering,
  sorting and paging happen client-side (works offline too).

### Departures page
- Summary cards: upcoming departures, seats booked / capacity, next departure,
  sold-out count.
- Tabs: Upcoming (default) · Past · All.
- Filters: search (tour name), tour, status (incl. Expired), guide, month.
- Columns: Tour, Dates (formatted, with duration), Booked meter
  (booked/capacity, Kumo `Meter`), Spots left, Guide, Status badge, actions
  (Edit, View tour, Delete with confirm dialog). Sort by date (default asc),
  tour, spots left, status.

### Tours page
- Summary cards: total, live, drafts, upcoming departures.
- Filters: search (title/slug), country, difficulty, type (guided /
  self-guided), status (Live/Draft), flagship.
- Columns: thumbnail + title + slug (flagship marker), Country, Days,
  Difficulty badge, Price, Departures, Live/Draft switch (existing
  `toggleTourPublished`), actions (Edit, View on site, Delete with confirm).
  Sortable by title, days, difficulty, price, departures, display order
  (default).

### Dashboard
- Stat cards and recent lists rebuilt with Kumo `Surface`/`LayerCard`,
  `Badge`, `Link`; Recharts colours aligned to the Kumo brand token.

### Icons
- Phosphor everywhere in the admin, regular weight, size 16 in tables/buttons,
  20 in nav. Rating `<option>`s show "5 stars" text (options can't hold icons).

## Left to the builder
- Exact Phosphor icon picks per nav item.
- Visual details within Kumo's tokens (spacing, card layouts).
- Whether to add `getDepartures` fields (e.g. tour slug/image) — allowed if
  wrapped in the same `cachedQuery` key pattern.

## Verification
- `npm run build` passes; `npm run lint` no new errors.
- Browser: public pages unchanged; admin Departures/Tours filters, sort,
  paging, URL state, delete confirm and publish toggle work; mobile width OK;
  `grep lucide-react` returns nothing under admin paths.
