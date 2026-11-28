# Design & Architecture

Technical documentation for Roamwise — code structure, design patterns, data model, and implementation details.

For features, setup, and user-facing docs, see [README.md](./README.md).

---

## Tech Stack

| Concern | Choice | Why |
|---|---|---|
| Build | **Vite 7** | Fast HMR, static output; Node 22.12+ LTS or 24+ |
| UI | **React 18 + TypeScript** | Component model + type safety |
| Styling | **Tailwind CSS** | Utility-first, zero runtime |
| Map | **MapLibre GL JS 6** | Free OSM fork, no token; loaded only for Cinematic |
| Tiles | **Carto Voyager** | Free vector tiles, no API key |
| Images | **Wikimedia Commons API** | Free, CORS-enabled |
| State | **Custom hooks + localStorage** | No external state library |
| Routing | **URL hash** | Zero deps, back/forward works |
| Data | **Local JSON** | Ships with app, works offline |
| Tests | **Vitest 4** | Unit + integration coverage with Testing Library |

No routing or state-management library. PDF utilities and Capacitor plugins are
isolated behind lazy/platform boundaries; the native shell reuses the same UI.

---

## Project Structure

```
src/
├── App.tsx                        # Root layout, view orchestration, state wiring
├── index.css                      # Tailwind + keyframe animations
│
├── core/                          # Platform-agnostic logic (no DOM/component deps)
│   ├── types.ts                   # Shared TypeScript types
│   ├── lsKeys.ts                  # Centralized localStorage key constants
│   ├── featureFlags.ts            # Two-tier feature gate (free + paid)
│   ├── storage.ts                 # StoragePort-backed load/save helpers
│   ├── ports/
│   │   └── StoragePort.ts         # Storage interface
│   ├── adapters/
│   │   └── WebStorageAdapter.ts   # localStorage implementation
│   ├── hooks/
│   │   ├── useCountryStore.ts     # Country catalog, Recents/MRU, seed + lazy enrichment
│   │   ├── useSavedTrips.ts       # Saved-trip snapshot store (My Trips)
│   │   └── usePersistedSet.ts     # Reusable Set<string> + storage persistence
│   ├── data/
│   │   ├── itineraryRules.ts      # Rule-backed itinerary types/data
│   │   └── consolidatedCountry.ts # Lazy country-rule loader shared by hooks
│   └── utils/
│       ├── savedTrips.ts          # Saved-trip snapshot types + pure builder
│       ├── tripPlans.ts           # Itinerary generation (rule engine + generic)
│       ├── citySelection.ts       # DP city selection + day allocation (bounded knapsack)
│       ├── filterLogic.ts         # Pure filter functions (budget/experience)
│       ├── monthFit.ts            # Plan landing month-fit ranking (best → neutral → avoid)
│       ├── transport.ts           # TransportType enum, emoji map, detection
│       ├── googleMapsRoute.ts     # Google Maps Directions URL builder
│       └── months.ts              # Month constants
│
├── hooks/                         # Web/browser hooks
│   ├── useCountryRule.ts          # React wrapper around consolidated-country loader
│   ├── useHashView.ts             # Hash-based routing
│   ├── useBreakpoint.ts           # Reactive breakpoint (mobile/tablet/desktop)
│   ├── useInstallPrompt.ts        # PWA beforeinstallprompt + getInstalledRelatedApps + iOS detection
│   ├── useAppShare.ts             # App-level share (Web Share → wa.me → clipboard)
│   ├── useItineraryShare.ts       # Country/itinerary share (native PDF file → text → clipboard)
│
├── utils/                         # Web/browser utilities
│   ├── pdfExport.ts               # Print-to-PDF via hidden iframe (mobile: new tab); emerald/serif theme; brand logo letterhead; multi-stop section bands with per-country practical notes; emoji flags + icons in header/section titles; footer "Plan your own trip" app link. Also exports buildItineraryHtml() — the single source-of-truth itinerary document reused by the Share PDF
│   ├── pdfModel.ts                # Pure shared model both PDF paths consume: slices composed days into per-stop sections carrying each stop's own note + diet block (scope-agnostic, unbounded)
│   ├── pdfDocument.ts             # Styled PDF Blob for native file share (lazy chunk): rasterises the SAME buildItineraryHtml() the Export path prints via html2canvas → jsPDF addImage, so the shared PDF is pixel-identical to Export; paginate() breaks pages at card boundaries so a day/section/notes card never splits across a page (a card taller than a page is hard-split). Trade-off: rasterised text isn't selectable/searchable
│   ├── brandLogo.ts              # Roamwise brand mark (src/assets/brandMark.png) force-inlined by vite.config assetsInlineLimit for the PDF letterhead
│   ├── wikiImages.ts              # Wikimedia Commons image fetch + cache
│   ├── vehicleMarkers.ts          # Cinematic vehicle SVG assets + DOMParser-based node builder (no innerHTML)
│   ├── mapMarkers.ts              # Pure MapView marker element + hover-geometry helpers (unit-tested)
│   ├── countryInfo.ts            # Wikipedia/Wikidata country facts fetch + cache
│   ├── planningLinks.ts           # Curated external planning links per country
│   └── backup.ts                  # Full backup/restore, CSV/XLSX export, Save As dialog
│
├── components/
│   ├── views/
│   │   ├── MyTripsView.tsx        # Saved-trip gallery (My Trips) + SavedTripCard
│   │   └── plan/                  # Guided #plan wizard (grouped by responsibility)
│   │       ├── PlanView.tsx       # Entry orchestrator (auto-save, engagement, useReviewRoute)
│   │       ├── shell/             # PlanWorkspaceShell, PlanTripHeader, PlanCountrySwitcher, planActions, planDraft
│   │       ├── steps/             # PlanBasicsStep, PlanPlacesStep, DestinationPicker, PlanRouteSummary
│   │       ├── review/            # Route Canvas: TripReviewWorkspace/Canvas, TripContextRail, RailSection, PlanNotesSection, BorderHop, RouteLeversBar, RouteOrderEditor, SegmentAdjustDrawer, useReviewRoute
│   │       ├── save/              # TripSaveBar, PlanReviewReveal, PlanSavedToast, PlanShareButton
│   │       ├── controls/          # CityPicker, ExperiencePicker, FocusChips, DayLengthControl, BasisMenu, PlanFilters, PlanCityJumpNav, CityDetailModal
│   │       └── ui/                # PlanPopover, PlanMenu, sheetChrome, ItineraryToolbar
│   ├── country/
│   │   ├── ItineraryCinematic.tsx # Animated map fly-through (React shell — lifecycle + render)
│   │   ├── cinematic/
│   │   │   └── engine.ts          # Pure fly-through engine: path/bezier/bearing math, city-stop grouping, marker builders, rAF loop (unit-tested)
│   │   ├── itinerary/ItineraryView.tsx # Shared day renderer
│   │   └── panel/                # Surviving Plan rail atoms: CityCard, PanelSection, InfoSections, MonthHeatmap, ShareButton/shareText
│   ├── settings/
│   │   ├── SettingsModal.tsx      # Settings shell: General / Backup only
│   │   ├── SettingsNav.tsx        # Responsive keyboard-accessible tablist
│   │   ├── GeneralSettings.tsx    # Home country + default budget basis + About
│   │   ├── StorageLocationCard.tsx # Platform backup destination
│   │   └── SettingsUI.tsx         # SectionCard / StatusBanner / FieldLabel
│   ├── map/
│   │   └── HoverCard.tsx          # Wikipedia photo card on map hover
│   └── shared/
│       ├── PillGroup.tsx          # Segmented pill toggle
│       ├── FilterChip.tsx         # Portal-based dropdown chip
│       ├── ExperienceDropdown.tsx # Experience tag multi-select
│       ├── HomeCountrySelector.tsx# Home country dropdown
│       ├── DevFlagPanel.tsx       # Dev-only feature flag panel
│       ├── AppInstallShare.tsx    # Header/menu Install / Open-app / Share controls
│       ├── FreTour.tsx            # First-run guided tour (luxury emerald/ivory hero·spotlight·install cards; Plan-first nav walkthrough incl. Trips)
│       └── Tooltip.tsx            # Portal-based tooltip

data/
├── rules/
│   ├── index.json                 # Manifest: 198 itinerary-backed destinations
│   └── {country}.json             # 198 lazy-loaded per-country rule files
└── worldCatalog.json              # 197-country sovereign coordinate/region fallback used by catalog seed builders

public/
├── manifest.json                  # PWA manifest (name, PNG+SVG icons, display mode)
├── sw.js                          # Service worker (cache-first statics, network-first HTML)
├── icon-192.png / icon-512.png    # PNG app icons (Android/Chrome install criteria)
├── icon-maskable.png              # Maskable PNG icon for Android adaptive icons
├── icon-*.svg                     # SVG icon sources (also listed in manifest)
└── og-image.png                   # 1200×630 Open Graph image for link previews
```

**Module boundaries.** A `@/*` path alias resolves to `src/*` (`tsconfig.json` `paths` + `vite.config.ts` `resolve.alias`; vitest inherits it). Convention: imports **within** a cohesive module stay **relative** (`./`, `../`); imports **reaching outside** it use the **`@/` alias**, so relocating a file never churns `../../../` chains.

**Test layout.** `src/test/` mirrors the source tree (e.g. `src/test/components/views/plan/review/…` covers `src/components/views/plan/review/…`); shared helpers stay at the root (`testUtils.ts`, `setup.ts`, `support/`). Tests import source via `@/…` only, so a test file can move without breaking imports; Vitest discovers `*.test.*` anywhere and coverage globs key on **source** paths, so relocating a test never affects the coverage gate.

---

## Key Design Patterns

### Hooks own state domains

| Hook | Domain |
|---|---|
| `useCountryStore` | Country catalog, implicit Recents/MRU (`recordPlanned`), notes, reload, and lazy enrichment |
| `useSavedTrips` | Saved-trip snapshot store (My Trips): upsert by route, favorite, remove |
| `useCountryRule` | Lazy-loading and caching consolidated per-country rule JSON |
| `usePersistedSet` | Reusable `Set<string>` + localStorage (DRY); reconciles cross-tab via `storage` events |
| `useHashView` | URL hash routing |
| `usePlanBuilder` | Guided planning funnel: rule loading, day auto-seed + pin, live plan (via the shared per-stop `stopPlan.ts` engine), auto→explicit city materialization |
| `useBreakpoint` | Responsive breakpoint state |
| `useInstallPrompt` | PWA install prompt capture, installed-in-browser detection (`getInstalledRelatedApps`) + `openApp`, iOS detection |
| `useItineraryShare` | Country/itinerary share: native PDF file (lazy, rasterised Export HTML) → native text → clipboard. Builds + caches the PDF Blob on prefetch (pointer/focus), keyed by a content signature, so `navigator.share` stays inside the user gesture (iOS transient-activation) |
| `useLifecyclePrompts` | Soft backup nudge — debounced, one at a time, snoozed by backup baseline |

No Redux, no context providers. `App.tsx` calls hooks and passes results as props.

### Core/web split

`src/core/` owns reusable domain logic, storage-backed state, and pure utilities. Web-facing code depends on core via relative imports, while adapter seams (`StoragePort` + `WebStorageAdapter`) isolate browser persistence from the rest of the application.

### Seed + Overrides

User edits stored as full objects in `tp_customs`. On load, customs override seed entries by name; `tp_deleted` tombstones removed seeds. Applies to countries — saved trips are independent snapshots keyed by route signature (see the Saved Trips section).

### Rule engine

```
useCountryRule(name) → import.meta.glob → data/rules/{name}.json (lazy, cached)
generateTripPlan(country, style, cities, days, rule)
  ├─ rule found → per-day activities, costs, hotels, routes from rule data
  └─ no rule   → generic algorithm fallback for resilience/custom entries
```

All 198 manifest destinations currently ship with offline rule JSON coverage, but the generic fallback remains as a safety net.

### City selection & day allocation (`citySelection.ts`)

When a rule-backed itinerary is generated for **D** days, the engine must decide
*which* cities to include and *how many* days each gets. This is solved optimally
with a **bounded-knapsack dynamic program**, not greedy heuristics:

```
scoreCities(rule)            → per-city importance from real signals:
                               recDays (0.5) + content depth days.length (0.3)
                               + route prominence (0.2)   [popularity proxy]
cityDayValue(bounds, days)   → concave satisfaction: 0 below min, 0.7× at min,
                               1.0× at recDays, 1.15× at max (diminishing returns)
planItinerary(cities, D, …)  → DP over dp[t] = best value using exactly t days;
                               reconstructs allocation, fills exactly D when
                               feasible, else the fullest reachable trip
```

- **Concavity** makes the DP spread days across more worthwhile cities rather than
  over-stuffing one, while still filling the requested trip length.
- **Experience anchoring**: when the user focuses one or more experiences (and has
  *not* hand-picked cities), auto-selection is narrowed to the top one or two
  cities that deliver those experiences best (`topExperienceCities()` in
  `tripPlans.ts` — ranked by number of experience matches, then `scoreCities`
  importance, capped at `EXPERIENCE_CITY_LIMIT`). This keeps an experience trip
  anchored on the strongest destinations instead of sweeping in every city that
  merely lists the tag; it falls back to the full pool if nothing matches.
- `includeAll: true` (used when the user hand-picks cities) keeps every city and
  only allocates days; auto mode may drop low-value cities to fit a tight budget.
- Below-minimum budgets fall back to the single most valuable city (or all cities
  at their minimum when inclusion is forced), so callers always get a usable plan.
- Complexity **O(n·D·R)** — trivial at real scale (n≈4–8, D≤~40). Correctness is
  guarded by a brute-force optimality test.

Default trip length starts from rule `recDays`. The day slider then feeds `planItinerary`.

### Feature flags

Two-tier gating lives in `src/core/featureFlags.ts`. Paid features require both `paidFeatures=true` and the individual flag to be enabled.

**Owner release control.** Values come from `RELEASE_FEATURES[RELEASE_TARGET]` in `src/core/release/releaseConfig.ts`; `RELEASE_TARGET` is compiled in from the Vite mode (`web` by default, `android` for `vite build --mode android`). `resolveFeatureFlags(target, overridesAllowed, stored)` is pure: production builds return the release row unchanged, while Vite dev builds (`import.meta.env.DEV`) apply allow-listed `tp_features` overrides from the Dev Flags panel. The panel is lazy-loaded only in dev (absent from production bundles), and `setFeatureFlag` is a no-op outside dev. Backups still carry `tp_features` for compatibility, but production ignores it. These are local build controls, not entitlement security: a live kill switch would need a trusted remote config service, and a paid unlock would need Play Billing with server-side verification. User preferences (home country, budget basis, backup cadence) stay in their own keys.

| Flag | Default | Tier | Description |
|---|---|---|---|
| `paidFeatures` | `true` | system | Master gate for premium features |
| `tripRefinement` | `true` | paid | Keyless Google web handoff and four custom versions |
| `pdfExport` | `true` | paid | PDF export from itinerary views |
| `searchableHomeCountry` | `false` | free | Searchable home-country picker |
| `multiCountryPlanning` | `true` | free | Multi-select destination picker + trip tray on `#plan` (up to `MAX_TRIP_UNITS`); enabled by default |

### Guided planning wizard (`#plan`)

One-way planning funnel and the app's primary planning surface. Lives in `src/components/views/plan/` and is orchestrated by `PlanView.tsx` + `usePlanBuilder`. **It is the app's default landing view** — `App` passes `useHashView("plan")` and the brand/Home button routes to the same landing.

- **Steps**: **Basics** (party size via `PillGroup` + vibe/experience chips, with a live `PlanRouteSummary` route timeline that molds N=1) → **Which places?** (`PlanPlacesStep` — a *decision surface*: a consolidated dark **header card** carrying country identity + trip stats + a trip-scoped **"Who's going"** basis, then decluttered decision cards in a two-up grid on wide screens, a single per-country **Filters** control and **Sort**; shown only when a stop has cities) → **Your trip** (the unified **Route Canvas** review workspace — single and multi share one path). Steps are `["basics", ...(anyUnitHasCities ? ["cities"] : []), "review"]` — the Places step is conditional (skipped when no stop has cities) and the primary stop shares the same `usePlanBuilder` city state as the Review canvas's Adjust drawer, so picks stay in lock-step whether edited in the step or in Review; additional stops are curated via `useTripPlanner` and composed into the header stats. On desktop **Basics + Places sit on an elevated "stage"** — a bordered white panel centred in the canvas (`lg:my-auto` + card styling in `PlanView`) at `max-w-5xl` — so short steps read as an intentional luxe focal surface instead of floating on empty ivory (Review keeps its own `max-w-[1400px]` full-width workspace; mobile is full-bleed). Basics also swaps its centred hero for a **left editorial header** + **two-column layout** (questions left, live summary right) from `lg` up.
- **Header actions**: the wizard header carries route identity, stats, the active party-size basis, the Plan share action, and the saved-trip ★ favorite control. The redundant duration·cost chip is hidden on the Review step because `PlanTripHeader` already carries days·cost.
- **Unified Review workspace** (`TripReviewWorkspace` → `TripReviewCanvas` + `TripContextRail`, laid out by the shared `PlanWorkspaceShell`): the "Your trip" step is **one path for single- and multi-country trips**. It normalises the primary funnel (`usePlanBuilder`) + each additional stop (`useTripPlanner`) into one ordered `ReviewSegment[]`, folds them into a single plan (`composeTripPlan`, **N=1 byte-identical**), and lays out a **segmented composed itinerary** in the centre beside a trip-level **"Insights"** rail (`TripContextRail`). Each stop is shaped **inline** via its own ✏️ Adjust drawer (`SegmentAdjustDrawer`) — there is no separate Shape rail. On **desktop** the rail renders inline and collapses to a slim reopen tab (state persisted to `LS_KEYS.PLAN_UI`); on **tablet/mobile** the itinerary fills the screen and the rail opens as a bottom-sheet drawer from a sticky "Insights" bar (`useBackDismiss` + Escape close). Editing a stop's levers regenerates the composed plan live, so the traveller never steps back through the funnel. At N=1 the reorder/anchor levers mold away and the single itinerary renders full-width with one reference rail (full detail in the multi-country section below).
- **Step navigation & Back** (`PlanView`): a labeled, tappable **stepper** (`Basics · Places · Review`) in the header is the back affordance — tap an earlier step to revisit it (no "Step N of M" caption). Device/gesture **Back walks one step at a time** before leaving `#plan`, via a **persistent** `useBackDismiss` guard (a single `open` window spanning multiple dismissable levels that re-arms its history sentinel each Back). Rail drawers register on top, so Back dismisses an open drawer first, then steps. **On mobile the header compacts** (`PlanTripHeader` via `useBreakpoint`): first-stop-only route title + **+N** pill (full route in the `aria-label`), an **icon-only** basis control (`BasisMenu iconOnly`), and the **stepper is hidden on the Review canvas** (`hideStepperOnCompact`) to maximise itinerary space. The review footer is hidden below `lg`, so the workspace's mobile bottom bar (`PlanWorkspaceShell` `nav`) owns the wizard nav there as **one unified segmented toolbar** (a single rounded-full bar with hairline `divide-x` dividers — flanking `← Back` / `＋ Plan another` icon cells frame two labelled action cells — so it reads as a cohesive bar echoing the app tab bar below, not four mismatched floating buttons): `← Back` · a **Insights** cell (the `TripContextRail` bottom-sheet) · a **Tools** cell (the PDF/AI/Cinematic toolbar bottom-sheet) · `＋ Plan another`. The two middle cells share one `text-ink-1` weight and were renamed from the vague "Good to know"/"⋯ More" to content-indicating **Insights** / **Tools**. The primary **📤 Share** lives in the header (`PlanShareButton`, left of the ★ favourite) so it is never buried. Route Canvas levers shorten on mobile too (`Route`, `Jump`; aria-labels unchanged).
- **Itinerary actions** (`ItineraryToolbar`, built in `TripReviewWorkspace`): a single **slim, low-emphasis secondary action toolbar** (icon + tiny label ghost buttons, evenly distributed — matching the app's icon-control convention, not a wall of CTAs) with **🎬 Cinematic** (shown when the wizard is given a `mainMapRef` and the composed route has ≥2 mappable stops), **📄 PDF** (gated by `pdfExport`) and **Ask AI** (gated by `tripRefinement`), each control self-gated by capability/flag (the bar renders nothing when none is available). The primary **📤 Share** action is **promoted to the wizard header** (`PlanShareButton`, left of the ★ favourite) so it is never buried; it reads the same **order-aware composed plan** the canvas renders (via the shared `useReviewRoute` hook — see below), so a reordered route shares exactly what's on screen. The secondary toolbar node is built once and handed to **both** surfaces so it renders exactly once per breakpoint: on **desktop** the `TripReviewCanvas` pins it as a foot below the itinerary (`pinToolbar = useBreakpoint() === "desktop"`); on **tablet/mobile** it moves into a neutral **"Tools" bottom-sheet** (`PlanWorkspaceShell` `actions` prop) opened from the mobile bottom bar — reusing the same bottom-sheet pattern as the "Insights" rail. Cinematic now works for **single- and multi-country** Plan routes (see the scope-agnostic cinematic route model below).
- **`useReviewRoute`** (`src/components/views/plan/review/useReviewRoute.ts`): the order-aware composed route is owned by one hook (in `PlanView`), not buried inside the workspace, so **both** the header Share and the `TripReviewWorkspace` read the *same* model. It normalises the primary funnel + each additional stop into one ordered `ReviewSegment[]`, owns the visit `order` + `anchorName` display layers and all derivations (`orderedSegments`/`orderedCountries`/`orderedComposed`/`perCountryCost`/`routeStops`/`cinematicRoute`/`canCinematic`/`reorderStop`/`autoArrange`), and returns safe empty defaults on non-Review steps (`composeTripPlan([])` is empty-safe) so it obeys the rules of hooks. `TripReviewWorkspace` is now presentational (takes the `route` object).
- **Unified sheet chrome** (`sheetChrome.tsx`): every Plan overlay (`PlanWorkspaceShell` "Insights" / "Tools" sheets, `PlanPopover`, `PlanMenu`, `PlanFilters`, `PlanCityJumpNav`, and the `SegmentAdjustDrawer`) shares two atoms — **`SheetGrip`** (an emerald-tint band so the sheet colour reaches the rounded top edge) and **`SheetCloseButton`** (a crisp round **SVG ✕**), so all drawers read as one family; mobile sheet radius is unified to `rounded-t-3xl`.
- **Rail Notes** (`PlanNotesSection`, in `TripContextRail`): destination-notes behaviour (400ms debounce + blur flush, 4,000-char cap, "✓ Saved" flash) in the luxury theme; re-seeds on destination change; only renders when `onSaveNotes` is wired (i.e. `App` passed `store.updateNotes`). Has a header row ("Auto-saved as you type" + an **Expand** button) — the header gives the focus outline top-clearance so it isn't clipped by `RailSection`'s `overflow-hidden` — and an **expand-to-fullscreen** editor (bottom-sheet on mobile, centered dialog on `sm+`, Escape/backdrop/× to close) that shares the same value + handlers.
- **Inferred length, tuned per stop**: there is no standalone "how many days" step — length is inferred (`recommendedDaysForSelection`) and adjusted by `DayLengthControl` (in each stop's ✏️ Adjust drawer), a slider that commits on release, previews consequences inline (`projectCities`), and only opens a confirm dialog when shortening would drop a *hand-picked* city.
- **Auto→explicit city materialization**: while `selectedCities` is empty the plan auto-selects cities (DP fit); the Adjust drawer's `CityPicker` shows those as checked via `autoSelectedCities` (the country's real cities the auto plan visits, filtered from route labels). The first `toggleCity` **materializes** the auto set and applies the toggle (so tapping a pre-checked city removes it) and **pins the day count** so curating doesn't silently inflate length. "Reset to auto" clears the picks and unpins. The picker caps its height and scrolls locally, so a many-city country never makes the drawer endless.
- **Insights** (`TripContextRail`): the trip-level reference rail — an **honest budget ledger** (per-country ×nights line items + inter-country legs estimate + "flights extra" caveat, labelled with the active basis), a **Trip readiness** checklist, per-country `MonthHeatmap` "When to go", stopover/watch-outs/pairs-with tips, a per-country **Food & diet** card (veg/vegan availability + a few local ordering phrases; renders only when the destination's rule carries a `diet` block — domestic India today, scope-agnostic so it lights up for any scope that adds it), per-country **Before you go** (lazy `LearnAboutSection`/`PlanningResourcesSection`/`UsefulLinksSection`), and the **Notes** scratchpad (above). Each section renders only when a country carries that data, so the rail never shows empty chrome. The who's-going basis + headline stats live once in `PlanTripHeader`; the rail only reflects the active basis in the ledger. Sections use `RailSection`'s `variant`: on **desktop** each is a discrete bordered **`card`**; inside the tablet/mobile **"Insights" bottom-sheet** they switch to a **`flat`**, hairline-divided variant (no border/shadow) so the sheet body matches the Adjust/Filters sheets instead of nesting cards-inside-a-card. `TripContextRail` picks the variant by breakpoint.
- **Self-contained, no Country-Panel coupling**: the Plan page owns all destination detail and itinerary shaping; combine-with pills render as plain informational chips and there is no panel handoff.
- **Landing picker ordering** (`DestinationPicker`): the **Jump back in** board shows implicit Recents in MRU order (recorded when a destination enters Basics via `recordPlanned`, or when a saved trip is reopened, capped by `MAX_RECENTS=24`). Fresh users have no recents, so the board falls back to **Popular destinations** sorted by `popularityScore` desc. The picker is now the only destination-entry path: its own ordered multi-select tray (`onStart(countries)`) starts single- or multi-stop plans. It searches all 198 rule-backed destinations. Its chrome is an **editorial gradient hero** (shown on all breakpoints) over a **search row** (search box + an inline **month dropdown** reusing `PlanPopover` — anchored popover desktop / bottom-sheet mobile) and a **horizontally-scrollable region tab strip** (`Popular` (=All), `Asia`, `Europe`, `Middle East`, `Africa`, `Americas`, `Oceania`; `aria-pressed` toggles, **Popular default**). This keeps destinations above the fold on 375px rather than two always-on pill rows. Region **filters** the explore board; the month dropdown re-ranks the entire board by seasonality via `monthFit(country, month)` and `rankByMonthFit(list, month|null)` (stable best → neutral → avoid; best-window destinations get a ☀ cue, avoid-window destinations a muted ⚠ cue but remain visible). Region never touches the **Jump back in** recents (a filter must not empty recents); month may reorder them.
- **Resumable draft**: the funnel persists to `LS_KEYS.PLAN_DRAFT` via `planDraft.ts` (`load/save/clearPlanDraft`) — the ordered **`countries`** selection, step, cities, experiences, days, and pin survive refresh (`loadPlanDraft` migrates the legacy single-`country` shape to `countries: [name]`). `usePlanBuilder` takes an optional `initial` seed and guards its reset-on-country-change effect (skips first mount) so a hydrated draft isn't wiped. Backing out of destination selection clears the draft. Desktop rail collapse persists separately to `LS_KEYS.PLAN_UI`.
- **Multi-country selection (flag `multiCountryPlanning`, on by default)**: with the flag on, `DestinationPicker` chips toggle into an ordered selection (capped at `MAX_TRIP_UNITS` from `core/utils/multiCountry.ts`; pure `toggleTripSelection` helper) confirmed via a sticky **"Plan trip →"** tray; `onStart(countries)` seeds `PlanView`'s `selection` state (`picked = selection[0]`). With the flag off, a chip tap starts a single-country trip immediately (`onStart([c])`) — unchanged behaviour. The multi-country **Review** step composes and renders every stop as a segmented "Route Canvas" (see below).
- **Surfaces mold from the selection via the `DestinationSource` seam** (`src/core/trip/destinationSource.ts`): a scope-keyed port `{scope, unitNoun(Plural), popular(), resolveUnit(), comboRecommendations(), dayBounds(), experiencesFor(names), loadUnit(name), ruleStore}`. `getDestinationSource(scope)` returns the registered source — **`international` (`internationalSource.ts`, world countries) and `domestic` (`domesticIndiaSource.ts`, India states) are both live**; `TripScope = "international" | "domestic"` and `hasDomesticScope()` gates the landing scope toggle (`ScopeToggle`, shown only where a domestic dataset exists). Each source exposes its own lazy `ConsolidatedLoader` as `ruleStore`, so the primary stop's `usePlanBuilder → useCountryRule(name, source.ruleStore)` loads scope-correct rule JSON (domestic states glob `data/domestic/india/rules/*.json`). Flags are scope-aware via `unitFlag(name, scope, homeCountry)` (a domestic state has no ISO code, so it renders the home-country flag, e.g. 🇮🇳, instead of a 🌍 fallback); `PlanView` binds one `flagFor` callback threaded through every flag-rendering plan surface (default `getCountryFlag` keeps international unchanged). Nothing in the surfaces assumes "country". Key molded surfaces:
  - **`PlanRouteSummary`** — a read-only route timeline built purely from `selection` + a live per-stop `stopDays` map (`PlanView.routeStopDays`, each stop's *rendered* `plan.days.length`), falling back to `source.dayBounds(name).rec` only for stops whose rules haven't loaded yet. Because it mirrors the composed plan's per-stop lengths, the `~N days` total **matches the header's composed total** and updates as vibe/experience focus changes (rather than drifting from a static recommended baseline). It **molds to any stop count** — a single-destination selection (N=1) renders the one stop with no Anchor badge; a route badges the single longest stop **Anchor** (`Math.max` of the leg days) and draws a dot/connector rail. Titled **"Your trip"** for both.
  - **`PlanBasicsStep`** — party size always; **vibe pills** whenever the selection offers experience tags. For one unit these are its own tags; for a route they are the union of every chosen unit's experiences, loaded via `useTripExperiences(names, source)` (a stale-guarded hook over `source.experiencesFor`). Vibe overflow is handled by a **height-bounded scroll container as the base safeguard** (never a hard cap) plus a UX-only `visibleCap` prop (default `DEFAULT_VIBE_CAP=10`, `Infinity` disables) with a "+N more"/"Show less" toggle that sits outside the scroll area; any *selected* tag stays visible past the cap. The **Clear (N)** control sits on the "What are you into?" label row (right-aligned on desktop), only when a vibe is selected. On desktop it renders as a **two-column layout** (questions left, the live `PlanRouteSummary` as a companion card right); labels + pills left-align from `lg` up via `ExperiencePicker`'s `align="start"` prop while staying centred on mobile.
  - **`PlanPlacesStep`** — a *decision surface* over normalised `PlacesUnit[]`, Design D layout regardless of stop count. A consolidated dark **header card** carries: country identity (a static flag + name for one stop; a **dropdown country switcher** with a place-count badge for a multi-stop route — one stop at a time, scaling to any count / long names via `line-clamp`), trip **stats** (days · places · countries[multi only] · budget) and a trip-scoped **"Who's going"** dropdown (`budgetBasis`). Below it a section title (`Cities in {name}`) with an overflow-safe **focus subline** (`summarizeFocus`), a single per-country **`PlanFilters`** control (hosts that stop's **experiences**; anchored popover on desktop / bottom-sheet on mobile via `useBreakpoint`; count badge; hidden when the stop offers no tags) and a **Sort** dropdown. **Decision cards** follow design **"D3"** — a two-column card: the left column carries a ✓/+ affordance, city name, a one-line "known for" **brief** (`city.notes`) and **experience chips** (the traveller's `focusMatches` lit emerald, a few `otherExperiences` muted, capped at `MAX_CHIPS`); the right rail carries ≈recommended nights · ☀best window · ⚠**avoid window** (`worstMonths`) · a sparse "Top for X" signal — laid out in a two-column grid on `lg`; non-included cities collapse behind a "Show N more" tail. Each card carries an **ⓘ** affordance (non-nested — a full-card toggle still adds/drops the stop) that opens **`CityDetailModal`**, a responsive detail surface (bottom-sheet on mobile / centered modal on tablet+desktop via `useBreakpoint`, over the shared `ModalShell`) with the full `city.notes` brief, uncapped experience tags (focus lit), the ≈recommended stay and full ☀best/⚠avoid windows, and an add/remove action mirroring the card. Once a stop is hand-picked the **focus subline** (`summarizeFocus`) gains a compact inline **↺ Reset to suggested** pill (`onClearCities`). All popovers/switchers reuse the portal `PlanMenu`, which is **breakpoint-aware** (`useBreakpoint`): an anchored dropdown on desktop, a scrimmed `rounded-t-3xl` bottom-sheet with a branded header on mobile — so Sort/basis/switcher match the Filters/city-detail/rail sheets instead of floating over undimmed content. Experiences are **per-country** (see below); the header stats span the whole composed route.
  - **Header route summary** — long multi-country routes name the first `HEADER_ROUTE_STOPS` (2) stops, then a **+N** pill (wrapped in the shared portal `Tooltip`) reveals the full ordered route on hover/focus/tap; the `<h1 aria-label>` gives screen readers the complete route. No silent truncation.
- **Multi-unit trip funnel** (Basics · Places · Review all composed). The primary stop stays on `usePlanBuilder`; every *additional* stop is loaded and curated together, then all stops are composed into one plan:
  - **`source.loadUnit(name)`** resolves a unit name to a plan-ready `{country, rule}` (`LoadedUnit`) — the seed merged with detail data plus its rule chunk (the international impl uses `loadConsolidatedCountry` + `mergeCountryData`, falling back to `consolidatedToCountry` when there's no seed).
  - **`useTripRules(names, source)`** — a stale-guarded loader that resolves an array of units via `loadUnit` (mirrors `useTripExperiences`; unknown units are dropped).
  - **`useTripPlanner(units, seedExperiences, basis)`** — one hook owning `Record<name, {selectedCities, customDays, pinned, experiences}>` for the additional stops (never `usePlanBuilder` in a loop, so the rules of hooks hold as the route grows/shrinks). It derives each stop's itinerary and auto-picked cities, exposes per-unit `toggleCity`/`clearCities`, prunes dropped stops, and `composedPlan(primarySegment)` folds primary + additional stops into one plan. **Experiences are per-country**: `experiences: null` inherits the trip `seedExperiences` (from Basics), a non-null array is an explicit per-stop override (incl. `[]` = "deliberately none here"); `effectiveExperiences(name) = override ?? seed` drives that stop's city ordering, day recommendation and plan, and `toggleExperience`/`clearExperiences` diverge one stop without touching its siblings. Each `UnitPlan` exposes its effective `experiences` and its distinct `experienceOptions` (for `PlanFilters`). The primary stop's experiences stay owned by `usePlanBuilder`.
  - **`deriveStop` / `projectStopCities` / `orderCitiesByExperience`** (`core/utils/stopPlan.ts`, pure) — **the single per-stop derivation engine both hooks delegate to**, so a stop plans identically wherever it sits on a route (single-country is the N=1 case). Given a stop's `{country, rule, selectedCities, days, experiences, basis}` it returns its vibe-first `orderedCities`, `plan` (via `generateTripPlan`), `planCities`, and auto-picked `autoSelectedCities`. `usePlanBuilder` (primary) and `useTripPlanner` (additional stops) are now thin React state wrappers — rule loading + draft/seed restore differ, but the derivation math lives once here. Both also compute `recommendedDays` via the same `recommendedDaysForSelection` call (folding in the stop's hand-picked cities), so the auto-seed and "reset to recommended" target match across single and multi.
  - **`composeTripPlan(segments, basis)`** (`tripPlans.ts`, pure) — concatenates per-unit `days[]` and **renumbers them continuously across the route** (via `shiftPlanDays`/`shiftDayNumbers`, which shift the `Day N`/`Day N–M` numbers in each label + activity by the count of preceding days) so the composed plan reads Day 1..N end-to-end; `days.length` stays an honest count (labels only are rewritten). Sums cost ranges, names the route in the note, and aggregates warnings. **A single segment returns its plan unchanged, so the single-destination path is byte-for-byte identical.** Scope-agnostic — the same composition will serve a future domestic route of cities.
  - **Review "Route Canvas"** (`TripReviewWorkspace` → `TripReviewCanvas` + `TripContextRail`, laid out by the shared `PlanWorkspaceShell`). Review (single & multi) normalises the primary funnel (`usePlanBuilder`) + each additional stop (`useTripPlanner`) into one ordered `ReviewSegment[]`, then renders the whole route as one **segmented** itinerary: a composed emerald summary strip + a cross-route jump nav (`groupDays` across every stop) over per-segment blocks. **Route order and anchor are independent display layers** over the pick-ordered segments, tuned from a trip-level **`RouteLeversBar`** that sits once above the segments (so each stop header stays uncluttered — identity · ✏️ Adjust · collapse only (the whole emerald-tinted `bg-emerald-50/70` header band — a branded per-country "section" title bar — is a full-bleed collapse toggle via an `absolute inset-0` button behind pointer-events-inert content; **no numeric stop badge** (order reads from name + cumulative day range + the route bar); row 1 is flag · bold emerald name (the clear hero) · ✏️ Adjust · collapse chevron, and row 2 carries the stats line — places · day range on the left, per-stop budget pushed to the right so neither row is empty. The **anchor cue is a slim amber left accent bar** on the header band (not an inline pill competing with the name); the status is exposed to assistive tech via an `sr-only` "— anchor stop" on the heading)): the workspace owns an `order` index permutation (reordered from the levers bar's **Route order** popover — a `RouteOrderEditor` with **drag-and-drop** (⠿ grip, pointer-capture drag with a live drop indicator for desktop mouse + mobile touch) plus **keyboard Arrow Up/Down** reorder on the focused grip (focus restored to the moved stop), delegating to a pure `moveIndex(from,to)` in `core/utils/routeOrder.ts` — or one-tap **✨ Auto-arrange** — a nearest-neighbour chain from the anchor via pure `orderByProximity`/`haversineKm` in `core/utils/routeOrder.ts`, gated on ≥3 stops with finite coords) and an `anchorName` (importance ★, promotable per stop from the same popover). The **Route order** popover opens through the shared **`PlanPopover`** (portaled, anchored on desktop / bottom-sheet on mobile, Escape-restores-focus), and the compact **jump-to-city** dropdown (`PlanCityJumpNav embedded`) sits **inline on the same levers-bar row** so the toolbar is one line. **Total trip length is a read-only header stat**, retuned per stop via each stop's ✏️ Adjust drawer. Reordering **never unpicks** the primary stop — `composeTripPlan` is re-run in visit order to drive the summary/jump-nav/ledger/toolbar — so the byte-identical N=1 path is untouched. Both reset only when the pick *set* changes. Each block keeps its stop's **own rich `ItineraryView(seg.plan, seg.rule, "luxury")`** (transport separators, route/search/maps links, eat/hotel pills) because the composed plan concatenates days but loses per-country rule association; blocks are **collapsible** (the anchor opens by default, the rest fold to a scannable overview) and show a **cumulative route-relative day range** ("Days 4–8"); each block's **day cards renumber to the route timeline** (via `shiftPlanDays`), so a second stop's cards continue at "Day 4" rather than restarting at "Day 1". Transitions between countries render as **honest border-hop rows** (`BorderHop`): collapsed it is a single "Travel from X to Y" row (no invented transit time); expanded it is an informational **mode picker** — a great-circle-distance-derived indicative **flight** estimate (`~Nh`, from `haversineKm`) plus rail/road honestly marked "varies", since no per-pair transit data exists — and every mode notes hops cost no itinerary days. Each stop's shaping levers open in a focused **Adjust drawer** (`SegmentAdjustDrawer`, a `ModalShell` bottom-sheet on mobile / centered modal on desktop) via the stop's **✏️ Adjust** trigger — a **Shape** tab with the shared `FocusChips` (experience focus) + `CityPicker` (auto → hand-picked cities) + `DayLengthControl` (per-stop length) — these presentational components consume `usePlanBuilder` (the primary stop) or `useTripPlanner` (an additional stop) levers, so every stop shapes identically regardless of position — DRY), plus a read-only **Details** tab (per-stop reference: best/avoid windows, watch-outs, stopover tip, pairs-with) that only appears when the country carries that data. Each stop's shaping stays in its own Adjust drawer so a segment card never grows unboundedly. The right **`TripContextRail`** is trip-level reference only: a **Trip readiness** checklist (pure honest fallback + border-crossing count via `core/utils/tripReadiness.ts`), an **honest budget ledger** (per-country ×nights line items, an italic inter-country legs estimate, and a "flights extra" subtotal caveat) labelled with the active basis, per-country `MonthHeatmap` seasonality, per-country watch-outs/stopover tips, and a **Notes** scratchpad (`PlanNotesSection`) — sections render only when a country carries the data. The **who's-going basis and headline stats (days/countries/cost) live once in the persistent `PlanTripHeader`** — the rail and levers bar never duplicate the basis switch or the trip totals (the rail only reflects the active basis in the ledger). Each stop's **planning warning** (e.g. length auto-expanded) renders **inside that stop's own segment block**, prefixed with a ⚠️ and attributed to the country, rather than in an ambiguous route-level banner. The **cross-route jump nav** (`PlanCityJumpNav`) shows scannable pills on desktop for short routes but **collapses to a compact, country-grouped, portaled dropdown on every breakpoint once a route exceeds 5 cities** (bottom-sheet on mobile), so dense multi-country routes never crowd the strip; jumping to a city inside a **collapsed** country first expands that country (via `onJump`/`handleJump` + a `requestAnimationFrame` scroll once the day nodes exist) so the target is never a dead anchor. There is **no Shape rail** — every stop is shaped in its own Adjust drawer, so `PlanWorkspaceShell` renders the itinerary with a single reference rail for **both single- and multi-country trips**. **Single- and multi-country trips both render through this canvas** — at N=1 the segment list is just the primary stop, the reorder/anchor levers mold away, and `composeTripPlan` returns the plan unchanged, so the single itinerary stays byte-identical.
  - **Shared itinerary atoms**: `ItineraryToolbar` (Share/Cinematic/PDF/AI, each control self-gated by capability/flag) is extracted so the toolbar reads identically wherever it renders (DRY). `TripReviewCanvas` reuses the toolbar; there is no separate "back to top" control because the `RouteLeversBar` (with its inline Jump) is pinned above the itinerary scroll area on every breakpoint, so Jump is always reachable. Authoritative days·cost·places live once in `PlanTripHeader`, so no summary band repeats them.
  - **Unified `PlanTripHeader`**: the persistent Plan-journey header (a subtle leading **scope marker** — 🏠 {home country} for domestic / 🌍 International, role=img with an accessible label, no pill — + eyebrow + route identity with a single-name style badge or a multi-stop `+N` overflow pill, a slotted **Save-trip** control, and the labeled tappable stepper that doubles as back-nav) is one component shared across Basics/Places/Review, so the header reads consistently at every step. It molds to the selection (single name vs ordered route) and **sizes to each step via a `width` prop** (`narrow`/`wide`/`review`) so the header aligns to the step body (Basics + Places share `wide`/`max-w-5xl`; Review is the wide breakout). On Places/Review it also carries a **progressive stats strip** (whole-route days · places · countries · budget, computed from the composed plan) and a single **"who's going" basis pill** (`BasisMenu`, light variant), and on multi-stop Places it hosts the **country switcher** (`PlanCountrySwitcher`) as its `identitySlot` — so identity/stats/basis render once in the header (Places hosts its stats via this header, not a per-step dark card). The header stays layout-only: the save control is slotted in (`saveSlot`), keeping save logic in `PlanView`.
  - **`TripSaveBar`** (header cluster, Review only): saving a trip is fully **decoupled from any destination-list mutation** — the wizard **auto-saves the composed trip to My Trips** the moment the traveller reaches Review (and keeps it fresh as they tune it), via a content-signature-guarded effect (`onSaveTrip`, wired in `App.tsx` to `useSavedTrips.upsert`). `TripSaveBar` is now a **single refined ★ Favourite icon toggle** rendered in the `PlanTripHeader` top-right cluster beside the who's-going basis pill, styled to match the header's other circular icon controls. Save confirmation is **transient + first-run**: a one-time **`PlanReviewReveal`** celebration ("Your trip is ready ✨", persisted `LS_KEYS.PLAN_REVEAL_SEEN`, skipped for reopened trips) and a brief **`PlanSavedToast`** ("Trip/Route saved to My Trips", auto-dismissed via a cleaned-up 4s timer plus a ✕ for immediate dismissal, and lifted clear of the bottom nav/tab-bar chrome so it never overlaps the Back/Plan-another controls) **only when the traveller actually edits a settled plan** — merely arriving at Review, reopening a saved trip, or a page refresh's async hydration (lazy rules + auto-city/day settling) is absorbed silently within a short `SAVE_SETTLE_MS` grace window, while an explicit budget-basis switch always counts as an edit. The ★ toggle acts on the *saved trip snapshot* (`onToggleTripFavorite` → `useSavedTrips.toggleFavoriteByName`, keyed by the route signature) — the **same meaning of "favourite" as the My Trips ★**. The Plan journey favourites the saved-trip snapshot, not countries. On Review the sticky footer's **"Plan another"** is a **modest secondary** (compact ghost button — never the dominant primary), so the completed itinerary stays the focus and an accidental restart is unlikely. See **Saved Trips** below for the snapshot data model.

### Portal pattern

Filter dropdowns, tooltips, and experience picker use `createPortal` to avoid clipping from scroll/overflow containers in header and panel layouts.

### App navigation & header layout

- **Desktop**: a slim **luxury ivory/emerald** top bar (`bg-[#fbf9f3]/90` + backdrop-blur + `border-b border-[#e7e1d2]`) carrying an emerald wordmark + centered view pills (`Plan · Trips`, in an `#efe9db` track — the active pill is `bg-emerald-700 text-white`) + a right cluster of **Install/Open app · Share · Settings (⚙️) · Dev flag panel (dev-only)** (all restyled to the ivory palette: `#efe9db` chips, emerald-filled Install). The PWA `theme-color` (`index.html`) + manifest `theme_color`/`background_color` were aligned to the ivory bar so the mobile status bar/splash blend seamlessly.
- **Mobile**: a **fixed bottom tab bar** (ivory `bg-[#fbf9f3]`, `border-[#e7e1d2]`) owns primary navigation (the 2 views, Plan · Trips, icon-over-label with an emerald-tinted active pill behind the icon, `safe-bottom`); the top strip shrinks to brand + a compact **Install/Share + Settings** cluster (no hamburger menu). The bottom bar sits in the flex column so content scrolls above it.
- The install slot is context-aware: it shows **Install app** when the browser offers `beforeinstallprompt` (or iOS A2HS guidance), and swaps to a best-effort **Open app** action once `navigator.getInstalledRelatedApps()` reports the PWA is already installed but running in a browser tab. Nothing shows when running standalone.
- App-wide defaults (home country, default budget party size) live inside **Settings → General**, not in the header.
- `FreTour` is the **luxury emerald/ivory** first-run guided tour: immersive emerald-gradient **hero/install** cards (Welcome → Cinematic → Install → Ready) interleaved with light **ivory spotlight** tooltips (`bg-surface-1` + emerald accents + emerald pulsing target ring) that walk the remaining nav/settings targets in Plan-first order — **Plan → Trips → Settings**. Spotlight targets (`data-tour="nav-plan"`, `data-tour="nav-trips"`, `data-tour="settings"`) resolve to whichever element is visible per breakpoint (desktop pills vs. bottom bar tabs); its mobile positioning places a card above targets in the lower half of the viewport (e.g. the bottom tab bar).

### Saved Trips (My Trips)

- **Snapshot model** (`src/core/utils/savedTrips.ts`): a `SavedTrip` is a **self-contained snapshot** — `{id, name, stops: SavedTripStop[], basis, totalDays, costPerPerson, savedAt, favorite?}`, where each `SavedTripStop` is `{country, days, cities}`. It captures the composed plan at save time and is **independent of Recents and rule data**, so a saved trip stays viewable even if the underlying destinations later change or are removed. Pure `buildTripSnapshot(input, now?)` (time injected for testability) builds the persistable fields from the wizard's live plan state; `tripSignature(countries)` joins the ordered route with `" → "` and is the trip's `name`/identity.
- **Store** (`src/hooks/useSavedTrips.ts`): `{savedTrips, upsert, remove, toggleFavorite, reload}` backed by `LS_KEYS.SAVED_TRIPS`. `upsert` is **keyed by route signature** — re-saving the same ordered route updates the existing record in place (preserving its `id`, `favorite` and original `savedAt`) rather than duplicating; new trips prepend (newest-first). `PlanView` builds the snapshot from the ordered `selection` (attaching each stop's own loaded plan where the destination has rule data, so the route identity stays honest even for rule-less secondary stops) and calls `upsert` behind a content-signature guard so identical renders don't re-write storage.
- **View** (`src/components/views/MyTripsView.tsx`): a lightweight gallery — a **search box** (filters by route name / country / city, with a "clear search" no-results state) over the ★ favorites section then newest-first, each `SavedTripCard` showing flags + route name, city chips, `days · places · cost` (with the trip's saved basis icon) and a relative "saved" label; favorite ★ and delete (with `useConfirm`) actions; an empty state with a "Plan a trip" CTA. Both **+ New trip** and the empty-state CTA call `App.startNewPlan` (a `startNewNonce` bump) which lands a **fresh Plan landing picker** — the in-progress wizard draft (`tp_plan_draft`) is cleared, saved snapshots untouched — rather than resuming the last draft step. Each card is a **stretched-action** pattern — a full-card overlay `<button aria-label="Open {name}">` (z-10) reopens the route in the Plan wizard (`onOpen` → `App` seeds `PlanView` via `openTrip={stops,basis,nonce}` and switches to `#plan`, jumping to Review); the favorite/delete controls sit above it (z-20) as siblings so nested-interactive HTML is avoided. Lazy-loaded in `App` like the other views. Backup-recoverable via `BACKUP_KEYS`.
- **Reopen rehydration**: reopening a saved trip **fully restores its snapshot**, not just the country list. `App.openSavedTrip` builds an `OpenTripRequest` via pure `toOpenRequest(trip, nonce)` — the ordered `stops` (each `{country, days, cities, experiences}`) + `basis`. `PlanView`'s nonce-guarded restore effect snaps the active budget basis back to the saved one (via the `setBudgetBasis` prop → `setActiveBasis`, transient — the persisted default is untouched) and stages a `restoreSeed`, which feeds `usePlanBuilder` (primary stop, via `PlanBuilderSeed`) and `useTripPlanner` (additional stops, via `TripPlannerSeed`): each stop is pinned to its snapshot **cities + tuned length + experience focus**. Each stop's snapshot `days` is the **honest rendered length** (`plan.days.length`), not the pre-expansion pin the traveller last requested — the DP planner may expand a tight day count to fit the picked cities (e.g. 8 cities → 11 days, with a warning), so persisting `plan.days.length` means a reopened Norway that renders "Day 1-11" restores to 11d, not the stale 8d pin. Experience focus is captured per stop (primary = the builder's selected experiences, secondary = each unit's effective experiences) and restored as an explicit per-stop override, so the rehydrated plan reproduces exactly what was saved (a previously *inherited* stop becomes an *override* post-restore — accepted for snapshot fidelity). Restores are applied **once per nonce** (idempotent, so a stale prop never clobbers in-progress edits), are aligned to the *resolved* stop order, drop cities that no longer exist in current rule data, and — for the multi-stop path — wait until every seeded stop's rules have loaded before applying (mirroring the primary's rule-load gate), so a late-loading stop still gets its snapshot. The primary seed effect is deliberately declared **after** the recommendation re-seed effect so the restored length wins the mount flush instead of being clobbered by the still-unpinned recommendation. Both the My-Trips reopen (`openTrip` prop) and the landing **resume prompt** feed one shared `pendingOpen` restore pipeline (DRY); the restore effect **records the reopened route into Recents** (`onRecordPlanned`) and — via `reopenedRef` — keeps the auto-save effect **silent through hydration** (no `PlanSavedToast`, no reveal) until the plan settles, since a resume is not a user edit.
- **Resume vs start fresh**: when the landing `DestinationPicker` selection matches a saved trip (pure `findSavedTripForCountries(trips, names)` — exact ordered `tripSignature` first, else newest order-insensitive set match), `PlanView` shows an **emerald** `useConfirm` prompt: **Resume saved plan** (primary → rehydrates via `toOpenRequest` + `pendingOpen`, jumps to Review) or **Start fresh** (secondary → normal Basics). Dismissing the prompt (Escape / click-outside / device Back) is distinct from "Start fresh": it leaves the traveller on the landing picker with nothing started. That three-way outcome relies on `useConfirm`'s optional `onDismiss` side-channel (fired only on Escape/backdrop/Back, never the cancel button; the promise still resolves `false`, so boolean callers are unchanged).
- **Combos**: "Combine with" pills come from Country rule data, not trip data.

### Budget basis (party size)

- **Single source of truth**: `src/core/utils/budget.ts` owns the `BudgetBasis` type (`solo`/`couple`/`family4`), `DEFAULT_BUDGET_BASIS` (`couple`), basis meta (icon/label/long), `budgetForBasis(country, basis)` (per-basis lookup with fallback to the single `budget` string), `parseBudgetRange(str)` (the canonical `₹XL/₹XK` range parser reused by tiering and trip-cost scaling), and `deriveBudgetBreakdown(solo)` (scales a per-person range into couple/family totals via `BASIS_MULTIPLIER` — couple 1.77×, family4 3.45×, calibrated from the median ratios across all 198 rule-backed destinations). `filterLogic` re-exports `BudgetBasis` and reuses the helpers.
- **Budget tiering**: `getBudgetTier` classifies a budget string by its **range midpoint** — `parseBudgetRange` averages low+high so a `₹1.5L–₹3L` band reads as `mid` (₹2.25L) rather than `budget` off the lower bound alone. Buckets: midpoint ≤₹1.5L `budget`, ≤₹3L `mid`, else `premium`; unparseable strings fall back to `budget` (inclusive). Drives both the Trips budget filter and the Plan-tab day nudge (`BUDGET_DAY_FACTOR`).
- **Two-layer state** (`useBudgetBasis`): a persisted **global default** (`tp_budget_basis`) plus a transient in-session **active** value seeded from it. `setGlobalBasis` persists and resets active to it; `setActiveBasis` is temporary (not persisted). A corrupt stored value is guarded by `isBudgetBasis` and falls back to `couple`.
- **Controls**: **Settings → General** hosts the app-wide defaults — the home-country selector and a `BudgetBasisPills` segmented control (`variant="light"`, with label) bound to the **global** default. The Plan wizard's "who's going" basis pill (`PlanTripHeader` / `PlanPlacesStep`) edits only the **active** value (quick "play around") for the in-session itinerary cost.
- **Consumers of active basis**: `PlanView`/Route Canvas cost figures, PDF/share output, and `MyTripsView` (each trip's *saved* basis, captured in the snapshot, not the live active basis). The App threads `activeBasis` to each planning surface.
- **Cost model**: `generateTripPlan(..., basis)` computes plan cost from `budgetForBasis(country, basis)` scaled by `days / recommendedDays` (floor 0.2), so at the recommended length the plan cost equals that basis's budget chip. The resulting `TripPlan.costBasis` records the party basis; `planCostBasisIcon` renders the basis icon (👤/👫/👨‍👩‍👧‍👦) beside the cost, with `planCostBasisLabel` supplying an accessible `title`/`aria-label` (never shown as visible text). Custom versions preserve the System Trip's budget basis and estimates.

### Destination detail surfaces

Destination detail lives in the Plan wizard: Places cards and `CityDetailModal` cover city choice, while the Route Canvas `TripContextRail` hosts `MonthHeatmap`, watch-outs, stopover tips, notes, and lazy `InfoSections` (`LearnAboutSection`, `PlanningResourcesSection`, `UsefulLinksSection`).

### Cinematic map

Reuses the main MapLibre instance via `mainMapRef`. Disables user interaction on mount, adds GeoJSON route sources, animates fly-through with rAF, restores on close.

**On-demand map (MapLibre 6).** `App` does not mount `MapView` until the first animated cinematic (`onCinematicChange(true)` and no reduced-motion preference), then keeps it. `MapView` reports `onMapReady(map)` only after the style's `load` event, and `onMapError()` when the constructor throws (MapLibre 6 needs WebGL2) or the style fails before loading (e.g. offline). `App` tracks `mapStatus` (`idle → ready | failed`) and passes it to `PlanView`; `ItineraryCinematic` shows "Loading map…" and re-runs its main effect when `mapReady` flips, and a failed map renders `CinematicOverview` instead. A failed map is retried on the next cinematic. MapLibre 6 resolves its worker beside its own module URL, which bundling breaks, so `MapView` imports `maplibre-gl-worker.mjs?url` and calls `setWorkerUrl()` before creating the map. The map is wrapped in a scoped `ErrorBoundary` so a chunk/runtime failure degrades to the overview instead of the app-wide crash screen.

**Scope-agnostic route model** (`cinematic/engine.ts`): the animation consumes a pure, prebuilt **`CinematicRoute`** rather than a single `country`+`rule`, so single-country, multi-country, and a future domestic (India states/cities) scope all play through the same shell — a data swap, not a rewrite. Key pieces:
- `buildSegmentStops(plan, cities, rule)` — the lower-level primitive that groups one unit's days into ordered `CityStop`s, resolving coordinates from the supplied city list. It knows nothing about "country", so any `LoadedUnit`-shaped source flows through unchanged. `buildCityStops(plan, country, rule)` is a thin single-country wrapper.
- `CinematicSegment` — one plannable unit (`name`, `center`, `plan`, `cities`, `rule?`); `CinematicOrigin` — an optional departure gateway (`coords`, `city`, `label`); `CinematicRoute` — the flattened, ordered stop list + composed `plan` + merged `cityImages` + `overviewCenter`.
- `buildCinematicRoute(segments, { title, plan, origin, comboCountries? })` — composes N units into one route: concatenates each unit's stops in visit order, stamps a distance-derived **border hop** (`interUnitTransport`: ≥300 km → flight, else rail/road) onto the previous stop's `transportToNext`, merges city images, and frames the overview between the origin and the units' centroid. **N=1 is byte-identical to the single-country path.** Units whose stops resolve to no coordinates are skipped so a rule-less secondary stop can't break the route.
- `resolveHomeOrigin(homeCountry)` — the international departure gateway (with standard home-origin fallbacks). International trips pass this; a **domestic** scope passes `origin: null`, so the intro/return flight arcs are omitted and the route starts at the first city — the shell already gates every origin arc on `route.origin`.
- `buildSingleCountryRoute(plan, country, rule, homeCountry, comboCountries?)` — convenience wrapper used by the single-country wizard path.

The Plan wizard builds the route from `TripReviewWorkspace`'s ordered segments (so it respects the current visit order/anchor) and lifts a single `cinematicRoute` state in `PlanView` that both single and multi feed; the overlay is gated on a `mainMapRef` and a route of ≥2 mappable stops (`canCinematic`), and `onCinematicChange` reveals the always-mounted `MapView`. Multi-country cinematic plays origin arc → stop → border-hop → stop … with honest per-leg transport. All camera jumps pass through `cleanJumpOptions()` (strips undefined `bearing`/`pitch` → no NaN "failed to invert matrix").

Playback controls are ref-backed so the imperative animation reads live values without re-running the effect:
- **Pause** (`pausedRef`) — halts rAF ticks and dwell loops.
- **Speed** (`speedRef`, 1× / 1.5× / 2×) — divides every `rafAnimate` duration, `sleep`, `flyTo`/`flyAndWait` duration, and dwell hold, keeping camera flights and route-draw in sync.
- **Skip** (`skipActiveRef` flag) — fast-forwards every segment (`rafAnimate` snaps `onProgress(1)`, skip-aware `sleep`/hold loops resolve, `flyTo`→`jumpTo`) until the next city arrival, where it auto-clears and normal playback resumes. Idempotent, so rapid clicks simply advance more stops without state drift.
- **Prev** (`jumpToRef` target + `runId` replay) — the fly-through is forward-only, so stepping back re-runs the effect from the start with skip active and stops fast-forwarding only once the arrival index reaches the target. `savedViewRef` preserves the true pre-cinematic camera across replays, and `cityPhotoMap` is merged (not overwritten) so photos survive a replay.

---

## Data Model

### Country data tiers

| Tier | Source | Count | Content |
|---|---|---|---|
| **Catalog** | `data/worldCatalog.json` | 197 | `{ name, lat, lng, region }` — coordinate/region fallback for seed builders |
| **Manifest** | `data/rules/index.json` | 198 | Browse metadata + `inSeed`, `hasItinerary`, `recDays`, `maxDays`, `popularityScore`, `bestMonths`, `worstMonths` |
| **Rule JSON** | `data/rules/{name}.json` | 198 | Consolidated country data + day-by-day itinerary rules |

`data/worldCatalog.json` remains a 197-country sovereign coordinate/region fallback used internally by catalog seed builders; it is not a top-level view. The manifest expands coverage to 198 itinerary-backed destinations and bakes `bestMonths`/`worstMonths` into every entry, enabling fully offline full-catalog month-fit ranking on the Plan landing without lazy rule loads. `ManifestEntry` and seed builders surface those windows onto `Country` objects. The **`inSeed`** flag identifies 5 richer seed entries (Japan, Thailand, Switzerland, France, Italy) for catalog/enrichment; fresh users start with an empty Recents board.

### Core types

```ts
type Country = {
  name: string;
  lat: number; lng: number;
  bestMonths: string[];
  worstMonths?: string[];
  budget: string;              // "₹3L–₹5L" (display fallback)
  budgetBreakdown?: { solo: string; couple: string; family4: string };
  experiences: string[];
  avoid?: string[];
  combo?: string[];
  landmark?: string;           // Wikipedia title for hover image
    cities?: CityEntry[];
  stopoverNote?: string;
  links?: { label: string; url: string }[];
  notes?: string;
  diet?: { vegetarian: string; vegan: string; phrases: string[] };  // veg/vegan guidance (domestic India today), surfaced in the Insights rail + PDF when present
};

type SavedTrip = {
  id: string;
  name: string;              // route signature, e.g. "Japan → Thailand"
  stops: { country: string; days: number; cities: string[] }[];
  basis: BudgetBasis;
  totalDays: number;
  costPerPerson: string;
  savedAt: string;           // ISO
  favorite?: boolean;
};

```

---

## Keyless itinerary refinement

The default AI experience is an explicit web handoff, not a Google API integration.
`TripRefinementDialog` prepares a scoped itinerary/question and a JSON response template.
An explicit link opens `https://www.google.com/search?udm=50&q=...`, with the complete
prompt encoded using `URLSearchParams`, without requesting clipboard access.
The user converses there, copies back and pastes the final response,
previews changes, and explicitly accepts. No provider request, key, backend or
automatic return channel is involved. External links use `noopener noreferrer`;
private country notes are excluded. The query URL can appear in browser history;
privacy text discloses this before opening. These consumer URL parameters have no
documented stable API contract: Google may require sign-in, show ordinary Search
or ignore the query. A conservative app-side 8,000-character encoded-URL guard
preserves the full request through the disclosed legacy copy/open fallback;
no day, question or response-contract content is silently truncated. This guard
does not guarantee Google accepts every shorter URL. Prompt copying remains
available for failures, and the answer step can reopen a valid prefilled link.
The legacy provider/key/chat workflow is removed;
`tripRefinement=true` remains a separate premium capability.
Browser flags are not payment authorization: a real paywall needs trusted billing
and entitlements, and a managed API needs protected credentials and deliberate spend controls.
A managed Google proxy can avoid bespoke server code; see the proposed design below.

- **Progressive UI**: primary day-level `Ask AI`; secondary whole-trip action in
  the composed toolbar (mobile Tools). A question-first dialog has one explicit
  prefilled Google action (copy/open only for oversized URLs), then answer and preview steps. The wider preview shows readable
  single-column proposed day cards, with current activities/theme/notes and the
  explanation under optional disclosures. Naming and acceptance stay outside the
  scrolling body. The version picker is hidden until a custom snapshot exists;
  no empty full-width System Trip field.
- **Responsive control family**: `ui/PlanMenu` replaces the native version select,
  reusing the party/country picker menu. Checked radio-menu rows distinguish
  System Trip from custom snapshots; incompatible versions remain visible with
  `aria-disabled` and cannot activate. Selection failures keep the menu open.
  The picker shares the existing Route order/Jump toolbar, without an extra row
  or cost caption. Manage versions is an icon-led action inside the picker.
  Stored names remain capped at 60 characters; the selected label is ellipsized
  within 9ch on mobile / 18ch on desktop, with the full name in menu rows,
  hover text and an accessible description. Management returns focus to the
  picker, or the itinerary when deleting its final custom version.
  `ui/PlanDialog` wraps the existing accessible `ModalShell`: branded header,
  shared `SheetGrip`/`SheetCloseButton`, rounded mobile bottom drawer (85vh/dvh
  max, 92vh/dvh for the itinerary preview to retain reading space on small phones),
  safe-area spacing and centered desktop dialog. Assistant/preview, manager and
  deletion share its field/action styles; primary and destructive actions have
  distinct, consistent skins. Mobile fields use 16px text to avoid input zoom.
  `PlanMenu` also uses `ModalShell` on mobile for focus trapping, scroll lock,
  Escape and Back; an explicit return-focus target also covers touch browsers
  that do not focus tapped buttons. Desktop menus flip/scroll within the viewport,
  reposition across breakpoint changes and retain roving keyboard behavior.
  Scrollbar interactions count as inside the popup. Dialogs also intercept Back
  on tablet/desktop so the planner cannot step underneath an open assistant.
- **Protocol** (`core/utils/tripRefinement.ts`): schema 1, an eight-hex context
  fingerprint, summary, and day changes with global 1-based day number, exact
  displayed route-global day label, replacement activities and optional logistics/theme.
  The fingerprint includes the exact base itinerary, scope, origin, party and
  selected day; it prevents accidental mismatches, not malicious tampering.
  String/escape-aware JSON extraction accepts surrounding prose/fences. Validation
  rejects wrong contexts/labels, out-of-scope or duplicate days, empty activities
  and oversized fields (100k response, 30 activities/day, 2k/activity). Only
  activities/logistics can change. Destinations, overnight labels and day counts
  remain fixed. Prompt/preview labels match the renumbered canvas. Accepted
  activities set `DayEntry.activitiesUseGlobalDays` so composition does not shift
  route-global references a second time (including references to earlier stops).
  The response template contains one example, not a second copy of every day.
  Echoed days are ignored; no-op answers fail. Rich details/pace are dropped only
  when activities change, not for logistics-only edits. Original warnings are
  retained alongside the custom cost-estimate notice.
- **Base versus selected route** (`review/useTripRefinement.tsx`): `useReviewRoute`
  still produces the immutable System Trip. The hook overlays the selected
  snapshot for rendering/header/Share/PDF; normal System Trip autosave inputs are
  unchanged. Custom routes retain their saved stop ordering and join source
  metadata by destination name. Structural controls and Cinematic are disabled on
  customs. `ItineraryView` does not mix old rule-day details into custom content.
- **Versions** (`core/utils/tripVersions.ts`, `hooks/useTripVersions.ts`): schema 1,
  at most four named snapshots per scope/home/party/sorted destination set.
  Each stores ordered plans, id/name/timestamps and structural fingerprint.
  Structural compatibility uses destination names and original day labels,
  independent of display order and browser locale (fixed lexical sorting).
  Store validation checks shapes; a fingerprint mismatch marks only that version
  incompatible, not the whole store corrupt. Both stored and recomputed
  fingerprints must match the current base before overlay/selection.
  Incompatible snapshots remain manageable but
  cannot overlay changed city/day settings. Selection persists atomically with
  snapshots. Duplicate names/fifth saves fail without eviction; updates require
  the expected timestamp, with monotonic timestamps. Rename preserves active
  selection and has its own stale-write guard. Deletion confirmation uses one
  modal at a time; mode changes remount the shell to re-register mobile Back.
  Escape/Back cancels only deletion, preserving unsaved names and returning focus
  to its Delete button. A second Back closes management and restores Manage focus.
  Deleting returns focus to Close, or the stable itinerary workspace when the last
  version is removed and the picker disappears.
  Writes are bounded to 200 route buckets/2M serialized characters; malformed
  stores block mutations instead of destroying recoverable data. Cross-tab
  storage changes reload selection/data. localStorage is not transactional across
  tabs; timestamp guards reduce stale-update risk, not database-grade isolation.
- **Persistence**: the existing web adapter catches quota/security write failures,
  so new snapshot/draft writers verify readback before reporting success.
  `refinementDraft.ts` restores the unfinished question/response/name only for the
  exact route, base version and context when explicitly opened; drafts expire
  after 24 hours. Its bounded array retains up to eight separate context/base
  drafts without eviction; it also reads the earlier single-object format.
  Only edits trigger saves, not opening another request. Discard/acceptance
  removes only that context's draft. At capacity or on failed persistence, warn
  rather than replacing older work. Dialog visibility is ephemeral, never restored on mount or
  refresh. Dismissal retains the content without reopening it; only explicit Discard or a
  persisted acceptance clears it. Full backups
  include accepted versions/active selection with runtime validation and a restore
  preview count, but exclude pending drafts and retired provider data.
- **Exports**: custom text Share includes accepted activities/logistics and estimate
  caveat; normal System Trip summary sharing is unchanged. PDF/cache identity
  includes complete plan content, not just totals/day counts, preventing a cached
  System Trip PDF from being reused for activity-only refinements.

## Automatic in-app AI (proposed, not implemented)

**Product flow:** Ask AI -> type a question -> Generate -> readable proposed
itinerary -> Accept changes. Prompt preparation, the Google request and JSON
parsing happen inside Roamwise. No Google tab, clipboard, pasted JSON, provider
picker, traveller API key or compulsory Google sign-in. Acceptance remains
explicit: automation must not silently overwrite System Trip or a custom version.

### Recommended transport and rollout

Use **Gemini's supported API, not consumer Search AI Mode automation**. Google
sign-in does not expose a consumer conversation callback or transfer a consumer
subscription's allowance to our app. The earlier implication that we must write
a bespoke backend for any automatic response was too restrictive:
[Firebase AI Logic](https://firebase.google.com/docs/ai-logic) supplies a managed
Google proxy and Web SDK, keeping the private Gemini credential off the client.

1. **Limited free pilot:** use a lazy-loaded `RefinementService` adapter backed by
   Firebase AI Logic. Enable anonymous Firebase Auth and authenticated-users mode,
   enforce App Check with web attestation, restrict public Firebase API keys to
   the intended app/APIs, and lower the default 100 requests/user/minute quota.
   Anonymous auth counts as authenticated and needs no sign-in screen; Google
   account linking is optional later. Attestation can still require a challenge
   or fail, so show a recoverable error rather than promise invisible auth always.
   Pick an available stable economical model and explicitly approve project
   quotas, pricing and data-handling terms before enabling the pilot.
   A public pilot must enforce template-only mode with server-owned model/token
   configuration, or use the gateway below: client-side settings alone are
   defaults, not restrictions. Also configure available project/per-model quotas
   deliberately low, not just per-user limits. Use an operator-side
   kill switch (disable the AI Logic API or its inference quota where supported);
   a local flag or frontend redeployment cannot stop direct SDK callers.
2. **Before paid allowances or strict application usage budgets:** place the
   same adapter behind one small authenticated serverless generation endpoint.
   It verifies identity/App Check, checks server-owned entitlement, reserves the
   worst-case permitted generation budget atomically, fixes the model/prompt/
   token limits, validates inputs, calls Gemini and reconciles usage. Store
   credentials in managed secrets or use supported service-account IAM, never
   in Vite environment variables shipped to browsers. Disable the old direct
   Firebase inference route in the paid project's access configuration (or use
   a separate gateway-only project); otherwise callers can bypass the paywall.
   No multi-provider framework or always-on server is needed.

For the managed-proxy pilot, require versioned server prompt templates plus
**template-only mode**, which can
block untemplated Firebase AI Logic inference and keep model/output configuration
server-controlled. Both are currently **Preview**, not an SLA-backed foundation.
Verify input-bound enforcement and supported schema/configuration in a real
integration; do not assume arbitrary JSON Schema constraints work. Templates
cannot directly consult our entitlement database. If that preview dependency or
the pilot's looser abuse controls are unacceptable, use the small gateway from
the outset instead of rebuilding traveller-key setup.

### Contract and client lifecycle

- Add a separate, default-off automatic-generation gate under `tripRefinement`.
  Local flags control UX only; the paid gateway has its own authoritative kill
  switch and entitlement check. Keep Firebase initialization/network entirely
  outside offline planning, rendering and saved-version access.
- The service accepts a bounded question and minimal itinerary context: scope,
  origin, party, exact day labels/global numbers, required transfers and the
  selected base-version snapshot. Day requests get the selected day plus only
  necessary adjacent-route context. Never send private notes, backups, history,
  credentials or the whole local store.
- Use `application/json` structured output with the SDK's supported response
  schema for the existing `schemaVersion`, `contextId`, `summary` and `changes`
  protocol. Keep all existing runtime validation: correct context/base/day/
  label, allowed fields, bounded activities, fixed destinations/overnights/day
  counts, and non-no-op content. Constrained JSON is not semantic correctness.
  Bind returned content to an independent operation ID and captured base
  snapshot; the eight-hex context fingerprint is not authentication.
- Model/user text is untrusted data, never executable instructions or HTML.
  Render through existing text components; no tools with booking/payment rights.
  Validate source links before making them clickable.
- State: editing -> generating -> validating -> preview -> accepting, with
  recoverable offline/auth/quota/timeout/refusal/invalid-output errors. Disable
  duplicate submits, discard late/stale responses after cancellation/base change,
  and never regenerate or open a dialog automatically after refresh.
  Cancellation stops adoption of the result; it may not stop provider billing.
- Before sending, persist an operation ID and input digest in the scoped draft,
  bound to the exact question, base snapshot and day/trip scope. If persistence
  fails, do not start a paid operation. A manual retry reuses that ID; changed
  input gets a new ID. Persist the validated, unaccepted result in the draft too,
  within its existing size/count/24-hour limits, so refresh does not lose paid
  work or trigger a new generation. On explicit resume, reconcile an in-progress
  ID through a read-only gateway status endpoint, never a new generation call.
  Bind cached results/status to the authenticated user and verify the digest.
- Establish and test input/output-token, payload, response-size and elapsed-time
  ceilings before launch, within the parser's existing limits. Do not silently
  truncate a whole trip. Oversized requests fail clearly with the question
  preserved and a day-level alternative. Never partially apply an incomplete
  whole-trip answer.
  Verify the chosen model's billable reasoning/thinking tokens and any tool
  charges too, and include them in the reservation; explicitly constrain
  supported thinking settings. Truncated/refused/invalid results can still
  incur charges. Do not offer modes whose worst-case admitted cost is unbounded.
- No automatic generation/repair loop and no automatic retry after an ambiguous
  paid request. The gateway deduplicates operation IDs per authenticated user,
  compares their input digest and bounds result retention. In-progress/unknown
  operations retain their reservation until reconciled, rather than releasing
  budget and submitting the same uncertain call twice.
- In the direct managed-proxy pilot, local IDs prevent duplicate UI submissions
  but do not establish provider-side idempotency/status recovery. A refresh during
  an uncertain call must explain that limitation and must not resend it
  automatically. Require the gateway before promising durable paid-job recovery.
- Preserve the current preview, four-version cap, explicit create/update,
  immutable System Trip and shared exports. Never write trip versions or System
  Trip until acceptance; saving a temporary response draft is separate.
  Expiry/quota errors never block existing offline trips.

### Cost, trust and live-information boundaries

Firebase Auth/App Check and project/per-user rate limits reduce abuse; they are
**not** paid entitlements or a reset-proof per-person daily allowance. Anonymous
identities can be recreated. Remote Config/client localStorage cannot enforce
payment or spend. The paid gateway needs atomic account/project reservations,
server-priced bounded requests, low concurrency and a no-generation fallback
when its budget is exhausted. This bounds admitted model work, not every hosting,
attestation, database or third-party cost.

Firebase budget alerts do not stop usage. Firebase's newer spend-cap budgets
can pause supported services, but are **Preview and explicitly not hard caps**:
reporting/enforcement can lag by minutes and overages are billable. Use them as
defence in depth, never promise a zero-overshoot bill or unlimited free AI.
An app-owned project/configuration and quota owner are unavoidable even when
travellers have no setup. Review free-versus-paid model data-use terms; disclose
both itinerary processing and authentication/device attestation before loading
or initializing Firebase, not merely before the model request. Do not prewarm
the SDK when Ask AI opens unless that disclosure/consent has already occurred.
Do not enable raw prompt/response traces
by default; retain only necessary usage/error metadata, with deletion/retention rules.

For public transport and late starts, the model must preserve necessary transfers
and distinguish estimates from verified schedules/fares. A model-generated URL
does not prove a live timetable. Current official-source lookup/grounding requires
a separately tested supported model/tool/schema combination and bounded cost;
until available, show the uncertainty and official verification links, not
claims of live departures, availability or guaranteed feasibility.

### Implementation acceptance

Do not install Firebase, create cloud resources or activate billing as part of
this design-only work. On implementation approval: verify provider/project terms
and budgets first; implement the single service adapter and contract tests;
exercise live generation in a staging project; then test desktop/mobile day and
trip requests, custom-base updates/four-slot limits, malformed/stale/refused/
oversized results, cancel/reload, double submit, quota and no-network paths.
For the gateway also prove denied entitlement, concurrent budget reservation,
idempotent/uncertain operations and no direct-provider bypass. Roll out behind
the separate gate only after this evidence; fixture tests are not live-AI proof.

Official references:
[managed proxy](https://firebase.google.com/docs/ai-logic),
[structured output](https://firebase.google.com/docs/ai-logic/generate-structured-output),
[anonymous/authenticated mode](https://firebase.google.com/docs/ai-logic/auth-mode),
[security controls](https://firebase.google.com/docs/ai-logic/security-checklist),
[quotas](https://firebase.google.com/docs/ai-logic/quotas),
[template-only mode](https://firebase.google.com/docs/ai-logic/server-prompt-templates/template-only-mode),
[template limits](https://firebase.google.com/docs/ai-logic/server-prompt-templates/best-practices-and-considerations),
[spend-cap limitations](https://firebase.google.com/docs/projects/billing/spend-caps).

## Persistence

All keys live in `src/core/lsKeys.ts` — never hardcode strings.

| Key | Content |
|---|---|
| `tp_my_list` | Recents/MRU country names recorded when a destination enters Plan Basics (`MAX_RECENTS=24`) |
| `tp_customs` | User-added/edited Country objects |
| `tp_deleted` | Tombstoned seed country names |
| `tp_home_country` | Departure country (default: "India") |
| `tp_budget_basis` | Persisted global budget party size (default: "couple") |
| `tp_saved_trips` | Saved-trip snapshots (My Trips) |
| `tp_features` | Feature flag overrides |
| `tp_trip_versions` | Versioned, validated store of up to four custom itinerary snapshots per scope/home/party/destination set, with active selection |
| `tp_refinement_draft` | Pending Google handoff (question, response, name, request ID, target day/base); local-only, expires after 24 hours, excluded from full backup |
| `tp_last_backup` | ISO timestamp of last backup |
| `tp_backup_frequency` | Reminder cadence: daily / weekly / never |
| `tp_backup_schedule` | Backup reminder schedule metadata |
| `tp_backup_target` | Platform backup destination override (`filesystem`/`opfs`/`download`) |
| `tp_fre_done` | First-run experience completed/dismissed flag |
| `tp_plan_draft` | Guided Plan wizard draft (country / step / cities / experiences / days / pinned) — restores the funnel on refresh |
| `tp_plan_ui` | Guided Plan workspace UI state — desktop left/right rail collapse |
| `tp_plan_reveal_seen` | First-Review celebration (`PlanReviewReveal`) shown flag — one-time, never re-shows |
| `tp_lifecycle_dismissed` | Permanently dismissed lifecycle nudge ids (reserved for non-backup nudges) |
| `tp_lifecycle_baseline` | Backup-nudge baseline `{ backupAt, fingerprint }` — resets on backup, advances on snooze |
| `tp_schema_version` | Persisted-data schema version (current: 3; see Schema migrations) |

### Schema migrations

`src/core/migrations.ts` owns forward-compatible persistence upgrades:

- `SCHEMA_VERSION` is the current on-disk shape version (`3`).
- `MIGRATIONS` is an **append-only, ordered** registry of `{ version, description, migrate }`. Each entry upgrades data _to_ its `version`.
- `runMigrations()` is called once in `main.tsx` **before any hook reads storage**. It applies every pending migration in ascending order, then stamps `tp_schema_version`. It never throws — a failed migration is logged and boot continues (hooks still fall back to defaults via `loadLS`).
- Pre-versioning stores (data present, no version key) are treated as the v1 baseline; the v2 migration deletes legacy country-level `tp_visited` and `tp_favorites` keys; the v3 migration clears the legacy `tp_my_list` so the reused key starts as an honest empty Recents ledger. Then it stamps the current version.
- To evolve a shape: bump `SCHEMA_VERSION`, append a `Migration` with the new version, and add tests in `src/test/core/migrations.test.ts`.

### Platform-aware backup targets

Auto-backup is routed to a **capability-based** destination so app data stays findable and restorable per device (one PWA codebase, no desktop/mobile fork):

- `src/core/platform/platformProfile.ts` — pure `detectPlatformProfile(env)` (OS, form-factor, surface, capability flags: File System Access / OPFS / share-files / persistent-storage) + memoized `getPlatformProfile()`. iPadOS (desktop UA + touch points) is classified as iOS.
- `src/core/platform/defaults.ts` — `resolvePlatformDefaults()` chooses a `BackupTargetKind`: desktop prefers `filesystem` (a folder the user picks once, browsable in the OS file manager); mobile prefers silent `opfs`; both fall back to `download`. `autoImport` is enabled only for readable targets.
- `src/core/ports/BackupTargetPort.ts` + `src/core/adapters/backup/*` — swappable targets implementing `write` / `readLatest` / `configure` / `location`. Every persistent target stores data inside a dedicated `Roamwise/` app folder (created on demand via the shared `appDir.ts` helper) as a stable `roamwise-backup-latest.json`, so backups are grouped and re-readable. Filesystem persists the chosen `FileSystemDirectoryHandle` in IndexedDB (`handleStore.ts`) and re-verifies read/write permission.
- `src/utils/backup.ts` — `backupToTarget()` requests `navigator.storage.persist()` then writes via the active target (falling back to a download if not ready); `autoBackupToTargetIfOverdue()`, `restoreFromTarget()`, `canAutoImport()`, `hasAnyLocalData()`, and `getBackupTargetKind`/`setBackupTargetKind` support the flow. The serialized `BACKUP_KEYS` set covers all recoverable trip data — Recents (`tp_my_list`), custom destinations + tombstones, home country, **budget basis (party size)**, **saved trips (My Trips, including their saved-trip favorites)**, feature flags and accepted custom versions — each shape-validated on restore; temporary refinement drafts and retired provider data are excluded. Saved trips therefore survive backup/restore and re-appear in the My Trips dashboard.
- `App.tsx` — on mount, backs up overdue data, or on a fresh/empty device **offers** (never silently applies) a one-click restore when a backup is readable. Settings → Backup shows the active location and controls via `StorageLocationCard`.
- **Honest outcomes.** `saveLS()` verifies each write by read-back (the web adapter swallows quota errors), so callers get `false` when nothing was stored. Restore (`applyBackup`/`importFullBackup`) snapshots the keys it touches, verifies every write and, on failure, removes what it changed and puts the originals back, reporting whether that rollback was complete. Manual exports go through `core/platform/fileExport.ts`: `saveFile()` returns `saved` (picker write closed), `downloaded` (browser download), `shared` (Android share sheet) or `cancelled`; only `saved`/`downloaded` stamp `LAST_BACKUP`. Backup/CSV files above 10 MB/5 MB are rejected before `FileReader` runs. Target `readLatest()` implementations return `null` on storage errors.

### Platform seam (web and Android)

The web app and the Capacitor Android app share all product code. Platform differences sit behind a small seam in `src/core/platform/`:
- `runtime.ts` — `isNativeApp()`: compile-time `false` for the web target; in the Android build it checks the bridge Capacitor injects (`androidBridge`, the same signal `@capacitor/core` uses). No shared module imports `@capacitor/*` statically, so the web entry chunk carries no Capacitor code (plugin web stubs are emitted as never-loaded lazy chunks).
- `nativeRuntime.ts` — hardware Back → `history.back()` while the overlay sentinel/wizard history exists, else `App.minimizeApp()`; a capture-phase-safe document click handler opens external http(s) links with `@capacitor/browser` after the link's own React handler ran.
- `nativeShare.ts` — share sheet for text and files. Files are written as base64 to `cache/roamwise-shares/<uuid>/<sanitized name>` (pruned after 24 h); the whole read-write-share sequence is exclusive, and plugin cancellation maps to `AbortError`.
- `fileExport.ts` — `saveFile()` / `downloadFile()` used by backups, CSV/XLSX and the download backup target.
- `hooks/useDeviceBack.ts` — overlays register device Back when the layout is phone-sized **or** the app is native (tablets/landscape). `ModalShell`, `FilterChip`, `HomeCountrySelector` and `PlanPopover` use it; `PlanDialog` registers its own guard only where ModalShell does not; `PlanMenu`'s desktop portal keeps its own registration.
- `hooks/useEscapeDismiss.ts` — one last-opened-first Escape stack spans modal portals, menus, filters and Jump. Consumed input events and locked foreground dialogs never dismiss an underlying overlay. Jump also registers device Back above the wizard guard.
- Native-only behaviour elsewhere is limited to: no service worker or PWA install prompt, the public web URL for app sharing (`PUBLIC_WEB_URL`), OPFS-only private backups (share-sheet exports never stamp `LAST_BACKUP`), no file-input `accept` filter (Capacitor's chooser crashes on API 24-28), native PDF share instead of `window.print()`, and `useHashView` replacing (not pushing) an invalid landing hash so Back at the root backgrounds the app.

Android project (`android/`, Capacitor 8.6, minSdk 24, target/compile 36): application ID `io.github.piyush4793.roamwise` (single source in `app/build.gradle`, mirrored in `capacitor.config.ts` and checked by `src/test/core/release/androidConfig.test.ts`), `versionName` from `package.json`, versionCode `major×10^7 + minor×10^5 + patch×100 + build`, optional upload signing from env/`keystore.properties`, debug `applicationIdSuffix ".debug"`, FileProvider limited to `cache/roamwise-shares/`, `INTERNET` as the only app-declared permission (the merged manifest also includes AndroidX's app-scoped signature permission), Auto Backup limited to end-to-end-encrypted cloud backups on Android 12+, `androidScheme: "https"`/`hostname: "localhost"` pinned (the origin owns all WebView data), and `minWebViewVersion: 109` with an offline `native-webview-error.html`.

The web build's `scripts/offlineShell.ts` injects entry/static dependencies, CSS
and boot-critical lazy PlanView/FreTour into a content-versioned worker precache.
It excludes optional maps/PDF and the lazy destination rules; web destination
availability offline therefore depends on prior loading. Android bundles all
rules locally. Updates remain deferred until existing tabs close.
The reduced-motion Cinematic wrapper uses map types only; its animated child
acquires the runtime asynchronously and cancels late acquisition on unmount.

### Lifecycle prompts

Soft, non-blocking backup nudges surface at natural moments, at most one at a time and never focus-stealing. `useLifecyclePrompts` (`src/hooks/useLifecyclePrompts.ts`) computes the backup candidate and debounces it (default 600 ms) so nothing flashes during rapid state changes; `LifecyclePromptToast` (`src/components/shared/LifecyclePromptToast.tsx`) renders it as a bottom-centre `role=status` toast. `App.tsx` gates the toast off whenever any overlay (settings/chat/AI result/sheet) is open.

- **backup** — fires when the data fingerprint has grown ≥ `backupThreshold` (6) past a persisted baseline; its action runs a backup.

The backup nudge **snoozes** by advancing its baseline fingerprint (`tp_lifecycle_baseline`), so it returns only once enough *new* changes accumulate. A completed backup (new `tp_last_backup`) re-baselines automatically.

---

## Code Flows

### Offline plan generation
```
PlanView / stopPlan.ts → generateTripPlan(country, cities, days, rule, basis, experiences)
  → rule engine (experience-aware: boosts matching cities + orders day activities) or generic fallback
  → TripPlan { duration, costPerPerson, days[], note }
  → Route Canvas → Cinematic / PDF / Share / 🗺️ Route
```

### Refinement flow
```
Day/trip Ask AI -> scoped prompt -> explicit Google handoff -> pasted response
  -> strict context/day/label validation -> updated-itinerary preview
  -> explicit acceptance -> selected custom version -> shared renderer / PDF / Share
```

---

## Validation

```bash
npx tsc --noEmit    # type check
npm test            # vitest
npm run build       # tsc + vite build
```

Reusable coverage slash command:
- `/tc-improvement <scope>` uses the local `tc-improvement` Copilot skill to execute phased coverage work (integration risk-first -> unit/component depth -> threshold hardening).

### Testing expansion plan (Phase 1)

- Added App-orchestration integration coverage for browser-state hydration and hash-route transitions.
- Added shared test utilities in `src/test/testUtils.ts` for:
  - deterministic localStorage seeding
  - hash-route setup
  - deterministic timer control for timing-sensitive UI tests
- Current threshold policy remains strict for domain logic (`core/utils`, hooks, utils) and intentionally permissive for broad UI shells (`src/components/**`) until additional integration coverage lands.
- **Hard commit gate:** global floors of **93% statements, 95% lines, 87% branches and 92% functions** are enforced by `vitest run --coverage` (thresholds in `vite.config.ts`), wired into both the pre-commit hook and `npm run validate`. Never lower these floors. Backup targets are tested against a reusable fake File System (`src/test/support/fakeFileSystem.ts`) covering permissions, the dedicated `Roamwise/` app folder, and read/write round-trips.

### Testing expansion plan (Phase 2 complete)

- Expanded App orchestration integration tests to cover:
  - default-hash landing (Plan) and route switching across the two top-level views
  - Plan landing destination selection, region filtering, and month-fit ranking (`monthFit` / `rankByMonthFit`)
  - retained Settings/backup behavior and rejection of retired provider overrides

### Coverage-improvement agent model

Use a phased execution model for coverage work:
1. **Phase 1 (Integration risk-first):** lock critical journeys and known regression paths.
2. **Phase 2 (Component/unit depth):** cover branch-heavy logic inside touched modules.
3. **Phase 3 (Threshold hardening):** raise/verify thresholds only after stable behavioral coverage.

Per phase:
- add tests in small batches,
- keep deterministic mocks for timer/network/storage behavior,
- run full quality gates (`tsc`, `test`, `build`) before advancing.

---

## Performance

- **Code splitting**: Plan, Settings, Cinematic and the first-run tour are lazy-loaded; retired chat/provider/result chunks are not shipped. Run the production build for current sizes.
- **On-demand map**: MapLibre 6 (~1.1 MB chunk + ~0.56 MB worker) and its WebGL context load only for an animated Cinematic, not at startup; CARTO receives no request until then.

- **Idle-time enrichment**: `useCountryStore` enriches seed countries in `requestIdleCallback` chunks of 10 — first paint renders instantly with minimal seed objects, cards progressively hydrate. Any destination recorded in Recents (e.g. India, `inSeed: false`) is enriched on demand from its rule JSON, so tracked destinations show real budget/months/experiences — Recents are independent of the seed set. Bare catalog stubs are transparently upgraded to enriched data without discarding user edits.
- **Rule lazy-loading**: 199 JSON files in `data/rules/` loaded on demand via `import.meta.glob`, cached at module level in `useCountryRule`
- **Memoization**: `useMemo` across `App.tsx`, `useCountryStore`, `MyTripsView`, Plan Route Canvas derivations, and itinerary day grouping
- **Stale update guards**: `useCountryRule` + `fetchCountryInfo` discard results when selection changes before the fetch resolves

---

## Tailwind Conventions

- **Color tokens (single source: `src/core/theme/palette.ts`)** — the accent ramps live in one shared JS module (`BRAND` + `ACCENT`), which **`tailwind.config.js` imports** to define the `brand-*` / `accent-*` utility classes, so classes and runtime hex share **one source**. Neutrals stay in `tailwind.config.js`: ink `ink-1` (headings) / `ink-body` / `ink-2` (muted) / `ink-3` / `ink-4`; borders `line` / `line-strong`; surfaces `surface-1` / `surface-2` / `surface-3` / `surface-track`. **Accents**: `brand-50…950` (**primary**, currently the exact emerald hex — `brand-800` CTA text + **section-eyebrow labels**, `brand-700` links/values, `brand-200` hairlines, `brand-900`/`brand-950` gradient tails) and `accent-50…950` (**anchor/warnings**, currently the exact amber hex). `brand`/`accent` mirror emerald/amber exactly, so the look is unchanged. **Never write raw `emerald-*`/`amber-*` classes or `[#hex]` literals** — use `brand-*`/`accent-*` classes, or import `BRAND`/`ACCENT` from `palette.ts` for the few runtime hex call-sites (maplibre paint in `ItineraryCinematic.tsx`, print-HTML theme in `pdfExport.ts`, the slider gradient in `DayLengthControl.tsx`). **A rebrand = editing the two ramps in `palette.ts`.** The only hand-edited leftovers: the `#047857` `.focus-ring-emerald` outline in `index.css` (CSS can't import JS) and a couple of bespoke non-ramp print tints; `vehicleMarkers.ts` SVG colors are intentional **illustration art**, not brand tokens. **Section-eyebrow principle**: uppercase section-heading eyebrows use `text-brand-800` (e.g. "What are you into?", RailSection titles, Notes, Experiences headers in `PlanFilters`/`CityDetailModal`/`SegmentAdjustDrawer`); muted `ink-3`/`ink-4` is reserved for label+value stat micro-labels and soft captions.
- Text: labels `text-[10px]`, body `text-[11px]`/`text-xs`, headings `text-sm`/`text-base`
- Rounded: cards `rounded-xl`, chips `rounded-full`, inputs `rounded-lg`
- Spacing: section gaps `space-y-5`, inner card `space-y-3.5`
- Custom keyframes live in `src/index.css` (currently 8), not Tailwind config
# Android release hardening

Web and native builds share the React UI, pure planning engines and persistence
models. `src/core/platform/runtime.ts` is the platform capability seam;
`nativeRuntime`, `nativeShare` and `fileExport` isolate bridge lifecycle, external
navigation, exclusive sharing, cache retention and export outcomes. Android uses
the stable `https://localhost` origin; changing it after shipping loses access to
that origin's saved data. WebView 109 is the supported native floor.

Release gates are owner-controlled, per-target build configuration, not preferences
or purchase entitlements. Production builds ignore local overrides and fail when
`NODE_ENV` is not production. A future paid unlock requires trusted purchase
verification; no billing backend, paid API, analytics or ads are activated.

Pull-request CI validates the web app and unsigned Android artifacts independently.
The changelog check requires an Unreleased entry. The existing Pages workflow
deploys only the web `dist/` output on a push to `main`; native assets remain in
`dist-native/`. Successful CI and Pages deployment do not constitute a signed
Android release, physical-device QA or Play approval.
Android CI overrides the SDK action's default package list with `platform-tools`
before explicitly installing SDK/build tools 36; the retired `tools` package is
not available from current SDK repositories.

Cinematic has its own free `cinematic` release gate: enabled for web builds
(including phone browsers), disabled for Android builds. The itinerary toolbar
hides its action and `usePlanCinematic` rejects opening a journey when disabled,
so no cinematic map is activated. Turning the gate off also closes an active
journey without restoring it when re-enabled. This is target policy, not a
viewport-width check; owners can change either target in `RELEASE_FEATURES`.

Android's `MainActivity` owns the WebView's system-bar and display-cutout bounds,
including full-screen body portals such as Settings. Capacitor SystemBars inset
handling is disabled to avoid competing inset owners: its `native` mode can pass
bars through on WebView 140+ with `viewport-fit=cover`. Native padding and forwarded
insets are coordinated rather than adding a guessed status-bar height in CSS.
Keyboard resizing remains native (`adjustResize`); web layout is unchanged.
Rotation, keyboard and gesture/three-button navigation still require device QA.

Production HTML has a restrictive script CSP; printing binds event handlers from
the parent instead of embedding executable inline HTML. Map loading is explicit,
bounded and fails gracefully without WebGL2/network. Cinematic waits release their
listeners on completion, timeout and teardown. Web service-worker updates wait for
existing app tabs to close and never reload an active editor.

Saved-trip mutations verify storage before publishing state, preserve failed
changes for explicit retry, merge subsequent mutations into that pending state
and suppress false save confirmations. Destructive restore confirmation uses the
shared alertdialog shell while the underlying Settings shell stays locked. Backup restore
verifies writes and attempts rollback; an incomplete rollback is reported rather
than described as atomic success. See README's release checklist and the audit
report for measured validation and remaining owner/device/store steps.

Startup backup/probe work is one shared promise with separately cancelled effect
subscriptions, so React Strict Mode cannot discard its result or duplicate the
operation. Pointer cancellation clears route-drag state without committing order.
The home selector shares one close helper, restores its trigger for keyboard/Back
dismissal, preserves outside-click focus and keeps empty-result navigation unset.
Vitest defaults to two workers; the direct `test:coverage` entry forwards explicit
worker, pool and timeout flags rather than passing them to a trailing shell command.
