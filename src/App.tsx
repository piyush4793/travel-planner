import { useState, useCallback, useRef, useEffect, Suspense } from "react";
import type * as maplibregl from "maplibre-gl";
import { lazyWithRetry as lazy } from "./utils/lazyWithRetry";
import ErrorBoundary from "./components/shared/ErrorBoundary";
import type { MapStatus } from "./components/views/MapView";

// Lazy-load view and panel components — only fetched when first navigated/opened
const MapView = lazy(() => import("./components/views/MapView"));
const MyTripsView = lazy(() => import("./components/views/MyTripsView"));
const PlanView = lazy(() => import("./components/views/plan/PlanView"));
import { clearPlanDraft } from "./components/views/plan/shell/planDraft";
import { useBudgetBasis } from "./hooks/useBudgetBasis";
import { usePullToRefresh } from "./hooks/usePullToRefresh";
import { loadLS, saveLS } from "./core/storage";
import { LS_KEYS } from "./core/lsKeys";
import { useHashView, type AppView } from "./hooks/useHashView";
import { useCountryStore } from "./hooks/useCountryStore";
import { useSavedTrips } from "./hooks/useSavedTrips";
import { findSavedTripForCountries, toOpenRequest, type OpenTripRequest, type SavedTrip } from "./core/utils/savedTrips";
import { useBreakpoint } from "./hooks/useBreakpoint";
import { useLifecyclePrompts } from "./hooks/useLifecyclePrompts";
import LifecyclePromptToast from "./components/shared/LifecyclePromptToast";
import { useInstallPrompt } from "./hooks/useInstallPrompt";
import AppInstallShare from "./components/shared/AppInstallShare";
import { isBackupOverdue, autoBackupToTargetIfOverdue, hasAnyLocalData, canAutoImport, restoreFromTarget, backupToTarget } from "./utils/backup";

// Lazy-load heavy modals/overlays — only fetched when first opened
const SettingsModal = lazy(() => import("./components/settings/SettingsModal"));
const FreTour = lazy(() => import("./components/shared/FreTour"));
// Developer feature-flag overrides exist only in `npm run dev`; production
// builds compile this to null, so the panel is not shipped at all.
const DevFlagPanel = import.meta.env.DEV ? lazy(() => import("./components/shared/DevFlagPanel")) : null;

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const VIEW_META: Record<AppView, { icon: string; label: string }> = {
  plan: { icon: "🧭", label: "Plan" },
  trips: { icon: "🧳", label: "Trips" },
};

const NAV_VIEWS = Object.keys(VIEW_META) as AppView[];

export default function App() {
  const store = useCountryStore();
  const bp = useBreakpoint();
  const isMobile = bp === "mobile";
  const installPrompt = useInstallPrompt();
  const [view, setView] = useHashView("plan");
  const [homeCountry, setHomeCountry] = useState(() => loadLS(LS_KEYS.HOME_COUNTRY, "India"));
  const { globalBasis, activeBasis, setGlobalBasis, setActiveBasis, reload: reloadBudgetBasis } = useBudgetBasis();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [cinematicActive, setCinematicActive] = useState(false);
  const mainMapRef = useRef<maplibregl.Map | null>(null);
  // The map (MapLibre chunk, WebGL context, CARTO style/tiles) is created on the
  // first animated cinematic and then kept; reduced-motion summaries never need it.
  const [mapWanted, setMapWanted] = useState(false);
  const [mapStatus, setMapStatus] = useState<MapStatus>("idle");
  useEffect(() => {
    if (cinematicActive && !prefersReducedMotion()) setMapWanted(true);
    // A map that failed (offline, no WebGL2) is retried on the next cinematic.
    if (!cinematicActive && mapStatus === "failed") {
      setMapWanted(false);
      setMapStatus("idle");
    }
  }, [cinematicActive, mapStatus]);
  const handleMapReady = useCallback((m: maplibregl.Map | null) => {
    mainMapRef.current = m;
    setMapStatus((s) => s === "failed" ? s : m ? "ready" : "idle");
  }, []);
  const handleMapError = useCallback(() => {
    mainMapRef.current = null;
    setMapStatus("failed");
  }, []);
  const [backupBannerDismissed, setBackupBannerDismissed] = useState(false);
  const [restoreAvailable, setRestoreAvailable] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [lastBackupAt, setLastBackupAt] = useState(() => loadLS<string>(LS_KEYS.LAST_BACKUP, ""));

  useEffect(() => { saveLS(LS_KEYS.HOME_COUNTRY, homeCountry); }, [homeCountry]);

  // On mount: back up overdue data to the platform target, or — on a fresh
  // device with no local data — offer to restore from an existing backup.
  const startupBackup = useRef<Promise<"backed-up" | "restore-available" | null> | null>(null);
  useEffect(() => {
    let cancelled = false;
    startupBackup.current ??= (async () => {
      if (hasAnyLocalData()) {
        return await autoBackupToTargetIfOverdue() ? "backed-up" : null;
      }
      return await canAutoImport() ? "restore-available" : null;
    })();
    startupBackup.current.then((outcome) => {
      if (cancelled) return;
      if (outcome === "backed-up") {
        setBackupBannerDismissed(true);
        setLastBackupAt(loadLS<string>(LS_KEYS.LAST_BACKUP, ""));
      } else if (outcome === "restore-available") {
        setRestoreAvailable(true);
      }
    }).catch(() => { /* backup targets are best-effort at startup */ });
    return () => { cancelled = true; };
  }, []);

  const handleRestoreFromTarget = async () => {
    setRestoreBusy(true);
    try {
      const result = await restoreFromTarget();
      if (result.ok) window.location.reload();
      else setRestoreAvailable(false);
    } catch {
      setRestoreAvailable(false);
    } finally {
      setRestoreBusy(false);
    }
  };

  // Re-render when the dev flag panel toggles a feature (dev builds only)
  const [, forceUpdate] = useState(0);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const handler = () => forceUpdate((n) => n + 1);
    window.addEventListener("featureflag-change", handler);
    return () => window.removeEventListener("featureflag-change", handler);
  }, []);

  // Detect localStorage changes from other tabs (resilience)
  const [storageConflict, setStorageConflict] = useState(false);
  useEffect(() => {
    const LS_KEY_SET = new Set<string>(Object.values(LS_KEYS));
    const handler = (e: StorageEvent) => {
      if (e.key && LS_KEY_SET.has(e.key)) {
        setStorageConflict(true);
      }
    };
    window.addEventListener("storage", handler);
    return () => window.removeEventListener("storage", handler);
  }, []);

  const savedTrips = useSavedTrips();

  // Opening a saved trip reseeds the Plan wizard with its full snapshot (ordered
  // stops + per-stop cities/length + basis). The nonce makes re-opening the same
  // route re-apply (the wizard applies each nonce once, and restores the basis).
  const [planSeed, setPlanSeed] = useState<OpenTripRequest | null>(null);
  const openSavedTrip = useCallback((trip: SavedTrip) => {
    setPlanSeed(toOpenRequest(trip, Date.now()));
    setView("plan");
  }, []);
  // "+ New trip" / "Plan a trip" from My Trips: always land on a fresh Plan
  // landing picker rather than resuming the persisted draft. PlanView unmounts
  // on the Trips tab, so its in-mount nonce reset can't fire on remount — clear
  // the persisted draft here so the fresh mount has nothing to resume. The nonce
  // still covers the stay-mounted case; the saved My Trips snapshots are
  // untouched (only the wizard's working draft resets).
  const [newPlanNonce, setNewPlanNonce] = useState(0);
  const startNewPlan = useCallback(() => {
    setPlanSeed(null);
    clearPlanDraft();
    setNewPlanNonce((n) => n + 1);
    setView("plan");
  }, [setView]);
  // Resolve a saved trip for a picked country set (Plan landing resume prompt).
  const matchSavedTrip = useCallback(
    (names: string[]) => findSavedTripForCountries(savedTrips.savedTrips, names),
    [savedTrips.savedTrips],
  );

  // Soft refresh (pull-to-refresh): re-hydrate every persisted store from
  // localStorage without a full page reload — picks up edits made in another
  // tab or by an external import/restore.
  const softRefresh = useCallback(() => {
    store.reload();
    savedTrips.reload();
    reloadBudgetBasis();
    setHomeCountry(loadLS(LS_KEYS.HOME_COUNTRY, "India"));
    setLastBackupAt(loadLS<string>(LS_KEYS.LAST_BACKUP, ""));
  }, [store.reload, savedTrips.reload, reloadBudgetBasis]);

  // Disable the pull gesture while an overlay owns the screen, so its own
  // scrolling/gestures aren't hijacked.
  const overlayOpen = settingsOpen || cinematicActive;
  const { containerRef: pullRef, pullDistance, refreshing, threshold: pullThreshold } = usePullToRefresh({
    onRefresh: softRefresh,
    enabled: isMobile && !overlayOpen,
  });

  // The hidden cinematic MapView shows every My List destination; the former
  // app-level Trips filters were retired along with the old Trips dashboard.
  const filtered = store.myListCountries;

  // ── Lifecycle nudges (soft, non-blocking) ──────────────────────────────────
  // A coarse gauge of how much travel data the user has accrued; its growth
  // since the last backup drives the backup nudge.
  const dataFingerprint = store.myListCountries.length + savedTrips.savedTrips.length;
  const handleLifecycleBackup = useCallback(async () => {
    const result = await backupToTarget();
    if (!result.ok) {
      window.alert("Backup failed. Open Settings > Backup > Export to save a portable backup.");
      return;
    }
    setLastBackupAt(loadLS<string>(LS_KEYS.LAST_BACKUP, ""));
  }, []);
  const lifecycle = useLifecyclePrompts({
    dataFingerprint,
    lastBackupAt,
    onBackup: handleLifecycleBackup,
  });
  const lifecycleOverlayOpen = settingsOpen;

  return (
    <div className="flex flex-col h-viewport overflow-hidden bg-surface-3">
      {/* Header — luxury ivory/emerald top bar */}
      <header className="flex items-center gap-2 md:gap-3 px-3 md:px-5 pt-safe pb-2 md:pb-2.5 md:pt-2.5 bg-surface-track backdrop-blur-md border-b border-line-strong shadow-[0_2px_10px_rgba(20,40,30,0.05)] text-ink-1 shrink-0">
        <button onClick={() => setView("plan")} className="flex min-h-[32px] min-w-[32px] items-center justify-center gap-2 shrink-0 rounded-lg hover:opacity-80 transition-opacity focus-ring" aria-label="Home">
          {/* Brand icon — all screens */}
          <img src="icon-192.svg" alt="Roamwise" className="w-7 h-7 md:w-8 md:h-8 shrink-0 rounded-lg" />
          <span className="hidden md:inline text-lg font-black tracking-tight text-brand-900">Roamwise</span>
        </button>

        {/* Desktop nav pills */}
        <div className="hidden md:flex items-center gap-0.5 bg-surface-2 ring-1 ring-line-strong rounded-full p-0.5 mx-auto" role="navigation" aria-label="Main navigation">
          {NAV_VIEWS.map((v) => (
            <button key={v} onClick={() => setView(v)}
              data-tour={`nav-${v}`}
              aria-current={view === v ? "page" : undefined}
              className={`flex min-h-[32px] min-w-[32px] items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors focus-ring ${
                view === v ? "bg-brand-700 text-white shadow-sm" : "text-ink-2 hover:text-brand-800"
              }`}>
              <span aria-hidden="true">{VIEW_META[v].icon}</span> {VIEW_META[v].label}
            </button>
          ))}
        </div>

        {/* Mobile spacer — navigation lives in the bottom tab bar; pushes actions right */}
        <div className="md:hidden flex-1" aria-hidden="true" />

        {/* Desktop actions */}
        <div className="hidden md:flex items-center gap-2 shrink-0">
          <AppInstallShare
            canInstall={installPrompt.canPrompt}
            isIOS={installPrompt.isIOS}
            isStandalone={installPrompt.isInstalled}
            installedInBrowser={installPrompt.installedInBrowser}
            onInstall={installPrompt.promptInstall}
            onOpenApp={installPrompt.openApp}
            variant="header"
          />
          <button onClick={() => setSettingsOpen(true)}
            data-tour="settings"
            className="flex items-center justify-center w-8 h-8 bg-surface-2 hover:bg-surface-3 rounded-full text-sm transition-colors border border-line focus-ring"
            aria-label="Settings">
            ⚙️
          </button>
          {DevFlagPanel && <Suspense fallback={null}><DevFlagPanel /></Suspense>}
        </div>

        {/* Mobile actions — compact Install/Share + Settings (no hamburger menu) */}
        <div className="flex md:hidden items-center gap-1.5 shrink-0">
          <AppInstallShare
            canInstall={installPrompt.canPrompt}
            isIOS={installPrompt.isIOS}
            isStandalone={installPrompt.isInstalled}
            installedInBrowser={installPrompt.installedInBrowser}
            onInstall={installPrompt.promptInstall}
            onOpenApp={installPrompt.openApp}
            variant="header"
          />
          <button onClick={() => setSettingsOpen(true)}
            data-tour="settings"
            className="flex items-center justify-center w-9 h-9 bg-surface-2 hover:bg-surface-3 rounded-full text-base transition-colors border border-line focus-ring"
            aria-label="Settings">
            ⚙️
          </button>
          {DevFlagPanel && <Suspense fallback={null}><DevFlagPanel size="md" /></Suspense>}
        </div>
      </header>

      {/* Fresh-device restore offer — data found in the backup location */}
      {restoreAvailable && (
        <div className="bg-brand-600/90 text-white px-4 py-2 flex items-center gap-3 text-xs shrink-0">
          <span>📦 We found a saved backup for this app. Restore your travel data?</span>
          <button
            onClick={handleRestoreFromTarget}
            disabled={restoreBusy}
            className="focus-ring min-h-[32px] px-3 py-1 bg-white/20 hover:bg-white/30 disabled:opacity-60 rounded-lg font-semibold transition-colors"
          >
            {restoreBusy ? "Restoring…" : "Restore"}
          </button>
          <button
            onClick={() => setRestoreAvailable(false)}
            className="focus-ring min-h-[32px] min-w-[32px] ml-auto text-white/70 hover:text-white"
            aria-label="Dismiss restore offer"
          >✕</button>
        </div>
      )}

      {/* Backup reminder banner */}
      {savedTrips.saveError && (
        <div role="alert" className="bg-red-500/90 text-white px-4 py-2 flex flex-wrap items-center gap-3 text-xs shrink-0">
          <span>Your latest trip change could not be saved. Keep the app open, free some device storage, then retry.</span>
          <button onClick={savedTrips.retrySave} className="focus-ring min-h-[32px] min-w-[32px] px-3 py-1 bg-white/20 hover:bg-white/30 rounded-lg font-semibold transition-colors">Retry save</button>
        </div>
      )}
      {!backupBannerDismissed && isBackupOverdue() && (
        <div role="status" className="bg-accent-500/90 text-white px-4 py-2 flex items-center gap-3 text-xs shrink-0">
          <span>💾 You haven't backed up recently. Keep your travel data safe!</span>
          <button onClick={() => setSettingsOpen(true)} className="focus-ring min-h-[32px] px-3 py-1 bg-white/20 hover:bg-white/30 rounded-lg font-semibold transition-colors">Backup Now</button>
          <button onClick={() => setBackupBannerDismissed(true)} className="focus-ring min-h-[32px] min-w-[32px] ml-auto text-white/70 hover:text-white" aria-label="Dismiss backup reminder">✕</button>
        </div>
      )}

      {storageConflict && (
        <div role="alert" className="bg-red-500/90 text-white px-4 py-2 flex items-center gap-3 text-xs shrink-0">
          <span>⚠️ Data was changed in another tab. Reload to stay in sync.</span>
          <button onClick={() => window.location.reload()} className="focus-ring min-h-[32px] px-3 py-1 bg-white/20 hover:bg-white/30 rounded-lg font-semibold transition-colors">Reload</button>
          <button onClick={() => setStorageConflict(false)} className="focus-ring min-h-[32px] min-w-[32px] ml-auto text-white/70 hover:text-white" aria-label="Dismiss sync warning">✕</button>
        </div>
      )}


      <div className="flex-1 relative overflow-hidden" ref={pullRef}>
        {/* Pull-to-refresh indicator (mobile) — soft re-hydrate, no page reload */}
        {(pullDistance > 0 || refreshing) && (
          <div
            className="pointer-events-none absolute inset-x-0 top-0 z-30 flex justify-center"
            style={{
              transform: `translateY(${refreshing ? 10 : Math.max(0, pullDistance - 20)}px)`,
              opacity: refreshing ? 1 : Math.min(1, pullDistance / pullThreshold),
            }}
            aria-live="polite"
          >
            <div className="mt-1 flex items-center gap-2 rounded-full bg-white/95 px-3 py-1.5 shadow-md ring-1 ring-black/5">
              <span
                className={`inline-block h-4 w-4 rounded-full border-2 border-brand-600 border-t-transparent ${refreshing ? "motion-safe:animate-spin" : ""}`}
                style={refreshing ? undefined : { transform: `rotate(${pullDistance * 3}deg)` }}
                aria-hidden="true"
              />
              <span className="text-[11px] font-semibold text-brand-800">
                {refreshing ? "Refreshing…" : pullDistance >= pullThreshold ? "Release to refresh" : "Pull to refresh"}
              </span>
            </div>
          </div>
        )}
        {/* MapView — hidden by default, shown during Cinematic mode */}
        <div className={`absolute inset-0 transition-opacity duration-300 ${
          cinematicActive ? "z-10 opacity-100" : "-z-10 opacity-0 pointer-events-none"
        }`}>
          {mapWanted && (
            <ErrorBoundary fallback={null} onError={handleMapError}>
              <Suspense fallback={<div className="flex items-center justify-center h-full"><span className="text-sm text-ink-3">Loading map…</span></div>}>
                <MapView countries={filtered} onMapReady={handleMapReady} onMapError={handleMapError} />
              </Suspense>
            </ErrorBoundary>
          )}
        </div>

        <Suspense fallback={<div className="flex items-center justify-center h-full"><span className="text-sm text-ink-3">Loading…</span></div>}>
        {view === "plan" ? (
          <PlanView
            countries={store.myListCountries}
            savedTrips={savedTrips.savedTrips}
            budgetBasis={activeBasis}
            setBudgetBasis={setActiveBasis}
            homeCountry={homeCountry}
            onSaveTrip={savedTrips.upsert}
            isTripFavorite={(name) => savedTrips.savedTrips.some((t) => t.name === name && !!t.favorite)}
            onToggleTripFavorite={savedTrips.toggleFavoriteByName}
            onRecordPlanned={store.recordPlanned}
            onUpdateNotes={store.updateNotes}
            openTrip={planSeed}
            startNewNonce={newPlanNonce}
            matchSavedTrip={matchSavedTrip}
            mainMapRef={mainMapRef}
            mapStatus={mapStatus}
            onCinematicChange={setCinematicActive}
          />
        ) : (
          <MyTripsView
            savedTrips={savedTrips.savedTrips}
            homeCountry={homeCountry}
            onToggleFavorite={savedTrips.toggleFavorite}
            onRemove={savedTrips.remove}
            onOpen={openSavedTrip}
            onGoPlan={startNewPlan}
          />
        )}
        </Suspense>
      </div>

      {/* Mobile bottom tab bar — primary navigation on small screens */}
      <nav
        className="md:hidden shrink-0 flex items-stretch border-t border-line-strong bg-surface-track pb-safe shadow-[0_-1px_6px_rgba(0,0,0,0.05)]"
        aria-label="Main navigation"
      >
        {NAV_VIEWS.map((v) => {
          const active = view === v;
          return (
            <button
              key={v}
              onClick={() => setView(v)}
              data-tour={isMobile ? `nav-${v}` : undefined}
              aria-current={active ? "page" : undefined}
              className={`flex flex-1 min-h-[52px] flex-col items-center justify-center gap-1 py-1.5 text-[10px] font-semibold leading-none transition-colors focus-ring ${
                active ? "text-brand-800" : "text-ink-3 hover:text-ink-2"
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex h-6 w-11 items-center justify-center rounded-full text-lg leading-none transition-colors ${active ? "bg-brand-100" : ""}`}
              >
                {VIEW_META[v].icon}
              </span>
              {VIEW_META[v].label}
            </button>
          );
        })}
      </nav>

      {!lifecycleOverlayOpen && (
        <LifecyclePromptToast prompt={lifecycle.prompt} onAct={lifecycle.act} onDismiss={lifecycle.dismiss} />
      )}

      <Suspense fallback={null}>
        {settingsOpen && (
          <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} countries={store.myListCountries} homeCountry={homeCountry} onHomeCountryChange={setHomeCountry} budgetBasis={globalBasis} onBudgetBasisChange={setGlobalBasis} />
        )}

        <FreTour
          canPromptInstall={installPrompt.canPrompt}
          isInstalled={installPrompt.isInstalled || installPrompt.installedInBrowser}
          isIOS={installPrompt.isIOS}
          onInstall={installPrompt.promptInstall}
        />
      </Suspense>
    </div>
  );
}
