# Admin rebuild on Kumo (pass 1) Implementation Plan

> Executed natively in one session (user said "build it").

**Goal:** Tailwind v4 + Kumo + Phosphor across the admin; new shell; Departures,
Tours and Dashboard rebuilt with search, filters, sorting and pagination.

**Spec:** `docs/superpowers/specs/2026-12-04-admin-kumo-rebuild-design.md`

**Tech:** Next 16 App Router, Tailwind 4 (`@config` keeps the JS config),
`@cloudflare/kumo` 2.19, `@phosphor-icons/react` 2.1 (`/ssr` entry in server
components), drizzle + `cachedQuery`.

## Global constraints
- Public site must render as before (computed-style fingerprint of 11 public
  pages captured before the upgrade; diffs must be explained or fixed).
- Kumo type scale and brand colour apply only under `.kumo-admin`.
- No `lucide-react` import under `app/(admin)`, `app/(admin-auth)`, `components/admin`.
- Every new DB read goes through `cachedQuery` with a stable key.
- No test runner exists in this repo: verification is `tsc --noEmit`,
  `next build`, and browser checks.

## Review focus
1. URL with an unknown filter value or page beyond the last → falls back to
   valid state (page clamps, unknown filters ignored), never an empty crash.
2. Departure dates arriving as `Date` (live DB) or `string` (offline snapshot)
   → normalised with `toDateInputValue` on the server before reaching the client.
3. Tour/departure with null guide, country, image or price → renders "—".
4. Deleting a tour that still has departures/bookings → error toast, row stays.
5. Search typed fast → debounced URL updates, input never loses characters.

## Tasks
1. **Tailwind v4 + Kumo setup** — done (`f98594c`).
2. **Phosphor everywhere in admin** — codemod lucide → phosphor (`/ssr` for
   server files), glyph arrows in links → `ArrowRightIcon`/`ArrowLeftIcon`,
   rating options → "N stars". Verify: grep finds no `lucide-react`, tsc clean.
3. **Admin shell** — `components/admin/kumo-provider.tsx` (client:
   `LinkProvider` with `next/link`), `sidebar.tsx` on `Sidebar.*`,
   `topbar.tsx` with `Breadcrumbs`-free title + sign out `Button`, offline
   `Banner`; layout wraps everything in `.kumo-admin`.
4. **List toolkit** — `components/admin/list/`:
   - `use-url-state.ts`: `useUrlState<T>(defaults): [T, (patch: Partial<T>) => void]`
     reading/writing `useSearchParams` via `router.replace(…, { scroll: false })`,
     dropping keys equal to defaults; patching any non-`page` key resets `page`.
   - `sort.ts`: `sortRows<T>(rows, key, dir, accessors)`.
   - `list-toolbar.tsx`: search `Input` (debounced 250 ms) + filter slots + clear.
   - `sortable-head.tsx`: `Table.Head` with sort toggle + aria-sort.
   - `list-pagination.tsx`: Kumo `Pagination` + `PageSize` (10/25/50).
   - `stat-card.tsx`.
5. **Departures** — server page normalises rows (`DepartureRow`) and passes
   tours/guides options to client `departures-list.tsx`: tabs
   Upcoming/Past/All, filters tour/status/guide/month, sort
   date/tour/spots/status, `Meter` for booked/capacity, row menu (edit, view
   tour, delete via `deleteDeparture` + confirm dialog).
6. **Tours** — extend `getTours` with `featured_image_url`, `tour_type`,
   upcoming departure count; client `tours-list.tsx`: filters country,
   difficulty, type, status, flagship; sort title/days/difficulty/price/
   departures/order; Live switch via `toggleTourPublished`; row menu (edit,
   view on site, delete via `deleteTour`).
7. **Dashboard** — stat cards, recent bookings table, inquiries and upcoming
   departures lists on Kumo; Recharts colours from brand token.
8. **Verify** — tsc, `next build`, browser: public fingerprint, admin pages,
   mobile width.
