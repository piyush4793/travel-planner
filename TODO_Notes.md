# Current AI direction and monetization

The default AI direction now uses explicit keyless Google web handoff and
accepted custom versions. The old provider-key/chat workflow is removed;
API-key suggestions in historical brainstorming are superseded, not active work.

## Implemented

- Offline international/domestic planning remains independent from AI.
- Day-primary/trip-secondary Ask AI -> prefilled Google query (no outbound copy)
  -> manually paste the complete reply -> validated
  day-by-day preview -> accept, with optional comparison and fixed save controls.
- Full prompts are URL-encoded without truncation. An app-side 8,000-character
  encoded-URL guard clearly discloses the copy/open fallback for oversized
  requests. Prefer day-level requests for one-click opening. Google controls
  sign-in, AI Mode availability and whether prefill works; this is not an API.
- Closed assistants stay closed on refresh; draft content resumes only after an
  explicit Ask AI action for the matching context/base version.
- Pending requests stay separate without eviction; opening another day/trip does
  not erase one. Version names are suggested uniquely, and mobile Back/focus
  remains usable through deletion confirmation.
- System Trip stays unchanged; up to four named custom versions, with
  selection, further refinement, explicit update, rename/delete and backup.
- Independent `tripRefinement` premium capability; no live billing or checkout.
- Custom-trip controls follow the existing planner UI: `PlanMenu` version
  choices instead of a native dropdown; selected/unavailable row states;
  shared branded mobile bottom drawers for Ask AI/preview, management and
  deletion. Headers, fields, primary/destructive actions and safe-area handling
  are shared, with keyboard/Back/focus behavior retained.
- Version switching shares the existing Route order/Jump toolbar, without an
  additional row. Manage versions is inside the picker with an icon. Names
  retain the 60-character limit; the selected label is width-bounded with
  ellipsis and full names in the menu, hover text and accessible description.
- Mobile labels the destination-level lever "Route order", matching desktop.
  It is available for multi-country/state System Trips, intentionally absent
  for single-destination trips and structurally locked custom versions.
- Compact-control validation: 1,238 tests and 135 browser checks passed,
  including 320px layouts, full 60-character names, actual touch reordering
  and retained Anchor controls. Typecheck, coverage, unused-code and build
  gates passed; evidence uses structured responses, not live Google generation.
- Responsive-control validation: 1,234 tests and 108 browser checks passed,
  including small phones, short desktop viewports and open-picker rotation.
  Independent review findings for scrollbar dismissal and stale rotated
  placement were fixed; existing System/custom persistence remains covered.
- Desktop/mobile browser evidence uses structured fixtures, not a live Google
  account/conversation. Google controls sign-in, availability and output format.
- Prefilled-link validation: 1,230 unit/component tests and 90 desktop/mobile
  browser checks passed, including full query payloads, no normal clipboard
  access, encoded-length fallback and unchanged acceptance/version workflows.
  An isolated live Chrome URL check hit Google's human-verification page;
  actual AI Mode generation was not verified or bypassed.

## Earn revenue without burdening travellers

Keep offline planning, destination data, existing saved-trip access and backup/
export free. No intrusive ads, selling trip data, compulsory sign-in or charging
merely to open Google's consumer UI.

- [ ] Start with optional, clearly disclosed booking affiliates where genuinely
  useful (hotels, activities, transport/eSIM). Verify programme terms and price
  parity; retain non-affiliate links and never bias itinerary/ranking for payout.
- [ ] Test an optional one-trip pass or supporter purchase for real convenience
  (comparison, collaboration, richer export or sync), not the offline essentials.
  Show total pricing, avoid forced subscriptions/surprise renewals, and preserve
  read-only access/export of accepted versions after entitlement expiry.
- [ ] Consider managed in-app AI only if demand supports its cost: consent,
  server-held credentials, trusted entitlements, explicit usage/spend caps and
  offline fallback. Keep the free copy/paste path; do not promise unlimited AI.
- [ ] Choose one small experiment and agree success/stop criteria before billing
  work. Measure usefulness, upgrade interest, support/refund burden and cost per
  accepted edit using opt-in, privacy-preserving aggregates, not raw itineraries.
- [ ] Review disclosures, privacy, taxes and applicable store billing rules.
  A client-side feature flag is not secure payment authorization.

## Remaining refinement UX

- [ ] Optional full-version comparison beyond the acceptance preview; do not
  reintroduce dense two-column activity lists into the refinement assistant.
- [ ] Real-device/live-Google acceptance exercise, including manual JSON retries;
  app fixture tests cannot guarantee consumer Google response compliance.

## Duration recommendation repair plan (not executed)

**Reproduced:** Waterfalls + Fjords + Northern Lights + Hiking produces Norway
6d + Denmark 7d = 13d. Adding Food keeps Norway at 6d but reduces Denmark to
Copenhagen only, 3d, silently dropping Aarhus/Odense. No Danish matches currently
means "fall back to the full country"; one match means "only the champion city".
The greedy champion selection also depends on the order interests were clicked.

1. **Define stable intent.** Interests should enrich/rank a trip, not silently
   discard its existing coverage. Treat broad interests such as Food as activity
   preferences rather than exclusive destination filters. Preserve hand-picked
   cities and pinned lengths. When no selected interest applies to a country,
   keep a consistent country baseline rather than switching abruptly from an
   all-city fallback to one city when an additional interest starts matching.
2. **Replace order-sensitive coverage.** Resolve the complete set of interests
   together, with deterministic authored/signature matching, stable tie-breaks
   and explicit core/experience-complement cities. Canonicalizing tag order alone
   is insufficient: avoid a greedy first-tag-wins route. Keep one pure selection
   result shared by `resolvePlannedCities`, `recommendedDaysForSelection`,
   `deriveStop` and the actual engine; do not hide the issue with a previous-total
   clamp or component-specific estimates.
3. **Make route changes explicit.** Adding Food to the illustrated trip must not
   silently remove Aarhus/Odense. Keep coverage, or present a clearly labelled
   shorter alternative listing the dropped cities and require acceptance.
   Allow genuinely shorter proposals when useful, but explain the city/pace
   trade-off. Consider an explicit optional trip-length intent; never rewrite a
   user-pinned budget of days behind their back.
4. **Reconcile actual versus requested days.** After feasibility allocation,
   Basics, Places, Review, header, budget ledger, saved trip and exports must
   derive their displayed day counts from the same effective itinerary. The
   ledger currently uses `customDays` even when allocation expands the trip.
   Do not relabel days as hotel nights without an actual overnight model.
5. **Lock regressions before changing the algorithm.** Cover all 24 permutations
   of the four example interests; Food add/remove; unmatched interests in another
   country; already-covered/generic interests; pinned cities/lengths; automatic
   feasibility expansion; single/multi-country and domestic equivalents.
   Assert actual destinations as well as totals and cross-surface consistency.
   Reproduce in a browser before/after, then run bounded full validation.

Primary files: `src/core/utils/tripPlans.ts`, `citySelection.ts`, `stopPlan.ts`,
`src/hooks/usePlanBuilder.ts`, `useTripPlanner.ts`, and
`src/components/views/plan/review/useReviewRoute.ts` / `TripContextRail.tsx`.
No algorithm or duration behavior is changed by the current AI-layout revision.

## Legacy AI removal runbook (executed)

**Authorized and executed:** the user requested complete legacy AI cleanup.
The sequence below records the cleanup scope, not remaining implementation work.
Keep the new `tripRefinement` protocol, custom versions, previews and offline
planner. No commits/pushes without separate confirmation.

Verification: 140 test files / 1,226 tests pass; coverage 92.84% statements/lines,
88.80% branches, 90.13% functions, with existing floors unchanged. Typecheck,
knip, production build and diff checks pass. Desktop/mobile browser matrix:
83 checks, zero uncaught errors, 13 screenshots; Google responses are fixtures,
not live AI. Settings remains General/Backup even with old flag/data fixtures.
Old-backup regression coverage verifies supported fields restore without
reading, overwriting or reviving retired data.

Independent review found an original-backup compatibility edge: the complete
11-key version-1 format has six now-retired fields, exceeding the old generic
unknown-key threshold. Preview now ignores unsupported namespaced `tp_` keys,
while restore still writes only validated supported keys and the non-app junk
threshold remains. A complete-format regression and actual Settings upload/
preview/restore both pass. Design clarifications also cover server-enforced pilot
limits/kill switch, persisted operation IDs/results, explicit paid-job recovery
and disclosure before authentication/attestation SDK initialization.

Shipped-artifact evidence from consecutive local builds (raw / gzip kB):
SettingsModal 34.60 / 10.08 -> 25.84 / 7.75. ChatModal 34.67 / 11.27 and
AiItineraryModal 13.82 / 3.98 no longer exist. Production JS also contains no old
provider endpoints or retired plan/key storage strings. These are named-chunk
comparisons, not a claim about net total bundle size across shared chunks.

1. **Disconnect legacy orchestration and entry points.** In `src/App.tsx`,
   remove Chat/AiItinerary lazy imports, result/prompt/overlay state and handlers,
   `useAiPlanStore`, legacy reload/count/data-presence wiring and modal rendering.
   Remove `AiPlanRequest`/`buildRoutePlanPrompt` and `onPlanWithAi` plumbing from
   PlanView -> TripReviewWorkspace -> ItineraryToolbar. Remove remaining legacy
   plan counts/actions in Trips and any import/finalize/compare entry points.
   Keep the new day/trip `Ask AI` actions and `onRefineTrip`/`onRefineDay`.
2. **Remove provider setup from Settings completely.** Delete the AI navigation
   item, keys/provider state, validation/network requests, pricing/help/setup
   content, `ProviderPicker` and obsolete settings tab types. Preserve General,
   Backup, storage locations, restore/CSV/XLSX and other non-AI settings. Move
   retained SettingsModal and settings helpers from `components/ai/` to a neutral
   `components/settings/` folder; update lazy imports and mirrored tests.
   Stored flag overrides must never bring the old tab back.
3. **Delete the legacy modules and their exclusive types.** Remove
   `components/ai/ChatModal.tsx`, `AiItineraryModal.tsx`,
   `hooks/useChatSession.ts`, `useAiPlanStore.ts`,
   `utils/ai/llmProvider.ts`, and `core/utils/ai/{llmPrompts,llmSettings,llmTransform}.ts`.
   Remove obsolete provider/key/message/result types from `core/types.ts`.
   Trace `utils/importParser.ts` and `core/utils/planDiff.ts` consumers: delete
   legacy-only imports/comparison code; first decouple any genuinely shared
   planner-quality or generic import behavior instead of deleting it blindly.
   Do not remove any offline rule data, `DayEntry`/`TripPlan`, new refinement
   parser or current custom-version comparison preview.
4. **Retire feature/storage/backup wiring safely.** Remove `llmPlanning` from
   flags, dev metadata and tests, plus live readers/writers/constants for retired
   `tp_llm_keys`, `tp_llm_provider`, `tp_ai_plans`. Remove legacy backup whitelist,
   validators, preview counts and data-presence/nudge contributions. Preserve
   `tp_trip_versions`, its active choice, pending draft and the new capability.
   Old backups must still restore their supported non-legacy data. Leave raw
   legacy browser data untouched and inert unless deletion is explicitly
   requested: code cleanup is not authority to erase personal plans/credentials.
   Never log or commit any stored key values.
5. **Remove dead tests/docs/dependencies, not useful coverage.** Delete exclusively
   retired suites; update App/Settings/Plan/backup/flag integration tests to prove
   the legacy workflow cannot return even with old flag overrides or backups.
   Preserve/add focused coverage for retained General/Backup settings and the
   new four-version workflow. Update README, DESIGN, contributor guidance and
   changelog; mark historical API-key proposals superseded. Use knip to identify
   newly unused dependencies; change manifests only when removal is verified.
6. **Completion evidence.** Scoped source searches show no live provider setup,
   direct provider fetches, legacy imports/entry points or `llmPlanning` gates.
   Typecheck, existing coverage floors, knip and production build pass; no
   lowering thresholds to compensate for removed tests. Browser-check fresh and
   existing-data starts, Settings General/Backup, new Ask AI, System/custom
   selection, four-version cap, PDF/Share and old-backup compatibility on desktop/
   mobile. Record the shipped-chunk change and update local restart context.

## Google sign-in and seamless AI

Sign in with Google authenticates an account; OAuth grants access only to supported
APIs/scopes. Gemini API OAuth exists, but still requires an enabled Cloud project,
client/consent configuration and project quotas (plus billing for paid usage).
It does not expose a
verified consumer Google Search AI Mode conversation API or inherit that UI's
session as a request/response transport. Do not add a misleading sign-in button,
scrape private endpoints, or promise automatic replies from a Google tab.

The proposed automatic flow is documented in [DESIGN](DESIGN.md#automatic-in-app-ai-proposed-not-implemented): Firebase AI Logic can supply the managed Gemini proxy, with anonymous authentication instead of compulsory Google sign-in. A trusted gateway is required before enforcing paid allowances or strict application usage budgets. Operator configuration and any cloud/billing deployment still need approval. The current handoff remains explicitly external until real transport is implemented.

Official references: [Google sign-in / OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect)
and [Gemini API OAuth](https://ai.google.dev/gemini-api/docs/oauth).

## Automatic-generation implementation backlog (not started)

- [ ] Approve the limited-pilot versus gateway-first rollout in DESIGN, project
  owner, quotas/data-handling terms and any billable service setup.
- [ ] Add the lazy transport behind a separate default-off gate, with no
  traveller keys or mandatory sign-in; keep offline planning independent.
- [ ] Connect structured replies to existing runtime validation and acceptance;
  remove the handoff/answer-paste steps from the automatic path.
- [ ] Prove live staging generation plus bounded failures, cancellation/staleness,
  no automatic refresh generation and the unchanged four-version safeguards.
- [ ] Before paid allowances, prove trusted entitlements, atomic application
  budgets/idempotency and no direct-provider bypass. Firebase spend caps are
  delayed safeguards, not hard billing guarantees.

## Historical brainstorming (API-key/chat proposals retired)

Features:
1. We should have capability to select host country
3. Maybe we can use something to show zoom into globe, to zoom into country and then show 15-30s transitions for day-wise itinerary, Add animations to how day wise itenary would look like (Make this a wow factor). Try it for Norway but keep the code extensible. Animation should include different best ways of transports, use proper icons to show movement on map maybe.
4. Allow users to add their API keys for OpenAI, Claude and others to be able to get real time planning
4.1 This should be an extensible design, we should support current static replies but if we have api, we receive reponse from LLM models, transform it to our UI and show it to user
4.2 we should have a UI modal to add such settings, we can even have a walkthrough guide on how to add API for real time results
4.2 Add a search bar to be able to search a query like Give me plan to visit Norway in September for 2 people and 10 days (Intially showed as locked but on click it can redirect to settings page to help add API key to unlock the feature)
4.2.1 We should try to get results from LLM in such a format that we can transform it to easy understanding by User
4.2.2 Total estimation per person, then details should show the plan for the cities they would be visiting, day wise itinerary with day wise cost - 2 bugdet hotel, 2 mid segment, 2 luxury hotel suggestion, flight suggestions, excursion that can be covered, internal transfer required, local tour booking suggestion via klook or viator high rated with budget.
4.3 Additional section named Learn about country before visiting (or have a better name) - This should tell a little historical facts and modern take about cities, what to be cautionary about, which months are best to travel, which time should be completely avoided, what all countries can be combined while visiting and how can it affect bugdet, visa complication

First run experience

Create a way to link excel/google spreadsheet linked for backing up data and changes made by user
This would include anything we are updating in local storage or user list of countries, visited/not visited, Notes, and any other edits etc.

Make app UI responsive, it should work for ipad, monitors, TVs, mobiles


Link parsing is poor, make it work better
- Update readme, tests, clean up code

