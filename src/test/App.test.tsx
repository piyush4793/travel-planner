import { beforeEach, afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { render, screen, waitFor, act, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import App from "@/App.tsx";
import { setHashRoute } from "@/test/testUtils.ts";
import type { Country } from "@/core/types.ts";
import { useBreakpoint } from "@/hooks/useBreakpoint.ts";
import { hasAnyLocalData, canAutoImport, restoreFromTarget, isBackupOverdue, autoBackupToTargetIfOverdue } from "@/utils/backup.ts";
import { loadPlanDraft, savePlanDraft } from "@/components/views/plan/shell/planDraft.ts";
import { getStorageAdapter, setStorageAdapter } from "@/core/storage";
import { LS_KEYS } from "@/core/lsKeys";

const COUNTRY_NAMES = {
  JAPAN: "Japan",
  BRAZIL: "Brazil",
  CHILE: "Chile",
  PERU: "Peru",
} as const;

const ROUTES = {
  INVALID: "#invalid",
  TRIPS: "#trips",
} as const;

const NAV_TOUR_IDS = {
  TRIPS: "nav-trips",
} as const;

const TEST_IDS = {
  TRIPS_VIEW: "trips-view",
  TRIPS_COUNT: "trips-count",
} as const;

const FOOD_EXPERIENCE = "Food";

function navButton(tourId: string) {
  return document.querySelector(`button[data-tour="${tourId}"]`) as HTMLButtonElement;
}

const japan: Country = {
  name: COUNTRY_NAMES.JAPAN,
  lat: 35.6,
  lng: 139.7,
  region: "Asia",
  popularityScore: 88,
  bestMonths: ["April"],
  budget: "₹2L",
  experiences: [FOOD_EXPERIENCE],
};

const brazil: Country = {
  name: COUNTRY_NAMES.BRAZIL,
  lat: -15.7,
  lng: -47.8,
  region: "Americas",
  popularityScore: 70,
  bestMonths: ["May"],
  budget: "₹2L",
  experiences: ["Beach"],
};

let lastPlanViewProps: Record<string, unknown> | null = null;
let lastMapViewProps: Record<string, unknown> | null = null;

const recordPlannedMock = vi.fn();
const updateNotesMock = vi.fn();
const storeReloadMock = vi.fn();

const recentsSet = new Set<string>([japan.name, brazil.name]);

vi.mock("@/components/views/MapView.tsx", () => ({
  default: (props: Record<string, unknown>) => {
    lastMapViewProps = props;
    return <div data-testid="map-view" />;
  },
}));

vi.mock("@/components/views/MyTripsView.tsx", () => ({
  default: (props: Record<string, unknown>) => {
    const savedTrips = (props.savedTrips as Array<{ id: string; name: string }>) ?? [];
    const onGoPlan = props.onGoPlan as (() => void) | undefined;
    return (
      <div data-testid="trips-view">
        <div data-testid={TEST_IDS.TRIPS_COUNT}>{savedTrips.length}</div>
        <button type="button" data-testid="trips-go-plan" onClick={() => onGoPlan?.()}>
          Plan a trip
        </button>
      </div>
    );
  },
}));

vi.mock("@/components/shared/DevFlagPanel.tsx", () => ({
  default: () => <div data-testid="dev-flag-panel" />,
}));

vi.mock("@/components/views/plan/PlanView.tsx", () => ({
  default: (props: Record<string, unknown>) => {
    lastPlanViewProps = props;
    return (
      <div data-testid="plan-view">
        <h1>Plan your next escape?</h1>
      </div>
    );
  },
}));

vi.mock("@/components/shared/FreTour.tsx", () => ({
  default: () => null,
}));

vi.mock("@/hooks/useInstallPrompt.ts", () => ({
  useInstallPrompt: () => ({
    canPrompt: false,
    isInstalled: false,
    isIOS: false,
    promptInstall: vi.fn(),
  }),
}));

vi.mock("@/utils/backup.ts", () => ({
  isBackupOverdue: vi.fn(() => false),
  autoBackupToTargetIfOverdue: vi.fn(() => Promise.resolve(false)),
  hasAnyLocalData: vi.fn(() => true),
  canAutoImport: vi.fn(() => Promise.resolve(false)),
  restoreFromTarget: vi.fn(() => Promise.resolve({ ok: false, msg: "" })),
}));

vi.mock("@/hooks/useCountryStore.ts", () => ({
  useCountryStore: () => ({
    allCountries: [japan, brazil],
    myListCountries: [japan, brazil],
    myListNames: [japan.name, brazil.name],
    recents: [japan.name, brazil.name],
    recentsSet,
    recordPlanned: recordPlannedMock,
    updateNotes: updateNotesMock,
    reload: storeReloadMock,
  }),
}));

vi.mock("@/hooks/useBreakpoint.ts", () => ({
  useBreakpoint: vi.fn(() => "desktop"),
}));

describe("App orchestration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lastPlanViewProps = null;
    lastMapViewProps = null;
  });

  it("defaults to the Plan view when hash is invalid and supports top-level view switching", async () => {
    const user = userEvent.setup();
    window.history.pushState(null, "", ROUTES.INVALID);

    render(<App />);

    expect(await screen.findByRole("heading", { name: /Plan your next escape\?/i })).toBeInTheDocument();
    expect(window.location.hash).toBe("#plan");

    await user.click(navButton(NAV_TOUR_IDS.TRIPS));
    expect(await screen.findByTestId(TEST_IDS.TRIPS_VIEW)).toBeInTheDocument();
    expect(window.location.hash).toBe(ROUTES.TRIPS);
  });

  it("navigates to the Plan view (home) when the brand icon is clicked", async () => {
    const user = userEvent.setup();
    setHashRoute("trips");
    render(<App />);

    expect(await screen.findByTestId(TEST_IDS.TRIPS_VIEW)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Home" }));
    expect(await screen.findByRole("heading", { name: /Plan your next escape\?/i })).toBeInTheDocument();
    expect(window.location.hash).toBe("#plan");
  });

  it("clears the persisted Plan draft when 'New trip' is clicked from My Trips (fresh landing, not a resume)", async () => {
    const user = userEvent.setup();
    savePlanDraft({ countries: [COUNTRY_NAMES.JAPAN], step: 2, cities: ["Tokyo"], experiences: [FOOD_EXPERIENCE], days: 7, pinned: true, scope: "international" });
    expect(loadPlanDraft()).not.toBeNull();
    setHashRoute("trips");
    render(<App />);

    const goPlan = await screen.findByTestId("trips-go-plan");
    const nonceBefore = lastPlanViewProps?.startNewNonce;
    await user.click(goPlan);

    expect(await screen.findByTestId("plan-view")).toBeInTheDocument();
    expect(loadPlanDraft()).toBeNull();
    expect(lastPlanViewProps?.startNewNonce).not.toBe(nonceBefore);
    expect(lastPlanViewProps?.openTrip).toBeNull();
  });
});

describe("App shell — pull-to-refresh, storage sync & mobile nav", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lastPlanViewProps = null;
    vi.mocked(useBreakpoint).mockReturnValue("desktop");
  });

  function pullContainer() {
    return document.querySelector("div.flex-1.relative.overflow-hidden") as HTMLElement;
  }

  it("shows the pull-to-refresh indicator while dragging and soft-refreshes past the threshold", async () => {
    vi.mocked(useBreakpoint).mockReturnValue("mobile");
    render(<App />);
    await screen.findByTestId("plan-view");
    const el = pullContainer();

    // A short pull surfaces the hint but stays below the trigger threshold.
    fireEvent.touchStart(el, { touches: [{ clientY: 0 }] });
    fireEvent.touchMove(el, { touches: [{ clientY: 60 }] });
    expect(screen.getByText(/Pull to refresh/i)).toBeInTheDocument();

    // Pulling further crosses the threshold and, on release, re-hydrates stores.
    fireEvent.touchMove(el, { touches: [{ clientY: 400 }] });
    expect(screen.getByText(/Release to refresh/i)).toBeInTheDocument();
    fireEvent.touchEnd(el);

    await waitFor(() => expect(storeReloadMock).toHaveBeenCalled());
    expect(screen.getByText(/Refreshing/i)).toBeInTheDocument();
  });

  it("surfaces a cross-tab storage-conflict banner and dismisses it", async () => {
    render(<App />);
    await screen.findByTestId("plan-view");

    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "tp_my_list", newValue: "[]" }));
    });

    expect(await screen.findByText(/changed in another tab/i)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/changed in another tab/i);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss sync warning" }));
    expect(screen.queryByText(/changed in another tab/i)).not.toBeInTheDocument();
  });

  it("renders the mobile bottom tab bar and switches views on tap", async () => {
    vi.mocked(useBreakpoint).mockReturnValue("mobile");
    const user = userEvent.setup();
    render(<App />);
    await screen.findByTestId("plan-view");

    const tripsTab = document.querySelector("nav button[data-tour='nav-trips']") as HTMLButtonElement;
    expect(tripsTab).toBeTruthy();
    await user.click(tripsTab);
    expect(await screen.findByTestId("trips-view")).toBeInTheDocument();
    expect(window.location.hash).toBe("#trips");
  });
});

describe("App handler wiring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lastPlanViewProps = null;
  });

  it("does not create the hidden map until a cinematic asks for it, then keeps it", async () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...original(q), matches: !q.includes("reduced-motion") })) as typeof window.matchMedia;
    onTestFinished(() => { window.matchMedia = original; });
    render(<App />);
    await screen.findByTestId("plan-view");
    expect(screen.queryByTestId("map-view")).not.toBeInTheDocument();
    expect(lastPlanViewProps?.mapStatus).toBe("idle");

    const onCinematicChange = lastPlanViewProps?.onCinematicChange as (active: boolean) => void;
    act(() => onCinematicChange(true));
    expect(await screen.findByTestId("map-view")).toBeInTheDocument();

    act(() => onCinematicChange(false));
    expect(screen.getByTestId("map-view")).toBeInTheDocument();
  });

  it("never loads the map for reduced-motion travellers (they get the static summary)", async () => {
    render(<App />);
    await screen.findByTestId("plan-view");
    const onCinematicChange = lastPlanViewProps?.onCinematicChange as (active: boolean) => void;
    act(() => onCinematicChange(true));
    expect(screen.queryByTestId("map-view")).not.toBeInTheDocument();
  });

  it("keeps a failed map latched until the cinematic closes, then permits a fresh load", async () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...original(q), matches: !q.includes("reduced-motion") })) as typeof window.matchMedia;
    onTestFinished(() => { window.matchMedia = original; });
    render(<App />);
    await screen.findByTestId("plan-view");
    const cinematic = () => lastPlanViewProps?.onCinematicChange as (active: boolean) => void;
    act(() => cinematic()(true));
    await screen.findByTestId("map-view");
    act(() => (lastMapViewProps?.onMapError as () => void)());
    expect(lastPlanViewProps?.mapStatus).toBe("failed");
    act(() => (lastMapViewProps?.onMapReady as (map: object) => void)({}));
    expect(lastPlanViewProps?.mapStatus).toBe("failed");
    act(() => cinematic()(false));
    await waitFor(() => expect(screen.queryByTestId("map-view")).not.toBeInTheDocument());
    expect(lastPlanViewProps?.mapStatus).toBe("idle");
    act(() => cinematic()(true));
    await screen.findByTestId("map-view");
    act(() => (lastMapViewProps?.onMapReady as (map: object | null) => void)({}));
    expect(lastPlanViewProps?.mapStatus).toBe("ready");
    act(() => (lastMapViewProps?.onMapReady as (map: object | null) => void)(null));
    expect(lastPlanViewProps?.mapStatus).toBe("idle");
  });

  it("keeps a failed trip save visible and retries it without claiming success", async () => {
    const storage = getStorageAdapter();
    onTestFinished(() => setStorageAdapter(storage));
    setStorageAdapter({
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => { if (key !== LS_KEYS.SAVED_TRIPS) storage.setItem(key, value); },
      removeItem: (key) => storage.removeItem(key),
    });
    const user = userEvent.setup();
    render(<App />);
    await screen.findByTestId("plan-view");
    act(() => {
      const save = lastPlanViewProps?.onSaveTrip as (snapshot: unknown) => boolean;
      expect(save({
        name: "Japan", stops: [{ country: "Japan", days: 1, cities: ["Tokyo"] }],
        basis: "couple", totalDays: 1, costPerPerson: "₹1L",
        savedAt: "2026-01-01T00:00:00.000Z",
      })).toBe(false);
    });
    expect(screen.getByRole("alert")).toBeInTheDocument();
    setStorageAdapter(storage);
    await user.click(screen.getByRole("button", { name: "Retry save" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(navButton(NAV_TOUR_IDS.TRIPS));
    expect(await screen.findByTestId(TEST_IDS.TRIPS_COUNT)).toHaveTextContent("1");
  });

  it("wires store-backed handlers into PlanView", async () => {
    render(<App />);
    await screen.findByTestId("plan-view");

    act(() => {
      (lastPlanViewProps?.onUpdateNotes as (name: string, n: string) => void)(COUNTRY_NAMES.JAPAN, "Bring a jacket");
      (lastPlanViewProps?.onRecordPlanned as (names: string[]) => void)([COUNTRY_NAMES.JAPAN]);
    });

    expect(updateNotesMock).toHaveBeenCalledWith(COUNTRY_NAMES.JAPAN, "Bring a jacket");
    expect(recordPlannedMock).toHaveBeenCalledWith([COUNTRY_NAMES.JAPAN]);
  });

  it("surfaces a cross-tab storage conflict banner and dismisses it", async () => {
    const user = userEvent.setup();
    setHashRoute("trips");
    render(<App />);
    expect(await screen.findByTestId(TEST_IDS.TRIPS_VIEW)).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "tp_my_list", newValue: "[]" }));
    });

    expect(await screen.findByText(/changed in another tab/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Dismiss sync warning" }));
    expect(screen.queryByText(/changed in another tab/i)).not.toBeInTheDocument();
  });

  it("ignores other applications' storage events and keyless events", async () => {
    setHashRoute("plan");
    render(<App />);
    await screen.findByTestId("plan-view");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
      window.dispatchEvent(new StorageEvent("storage", { key: "unrelated-setting", newValue: "changed" }));
    });
    expect(screen.queryByText(/changed in another tab/i)).not.toBeInTheDocument();
  });
});

describe("App fresh-device restore offer", () => {
  const realLocation = window.location;

  function stubLocationReload(): ReturnType<typeof vi.fn> {
    const reload = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        href: realLocation.href,
        hash: realLocation.hash,
        pathname: realLocation.pathname,
        search: realLocation.search,
        origin: realLocation.origin,
        host: realLocation.host,
        hostname: realLocation.hostname,
        protocol: realLocation.protocol,
        reload,
        assign: vi.fn(),
        replace: vi.fn(),
      },
    });
    return reload;
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    Object.defineProperty(window, "location", { configurable: true, value: realLocation });
  });

  it("keeps the restore offer live across Strict Mode's effect probe without probing twice", async () => {
    vi.mocked(hasAnyLocalData).mockReturnValueOnce(false);
    vi.mocked(canAutoImport).mockResolvedValueOnce(true);
    render(<StrictMode><App /></StrictMode>);

    expect(await screen.findByText(/We found a saved backup/i)).toBeInTheDocument();
    expect(canAutoImport).toHaveBeenCalledTimes(1);
  });

  it("runs a successful startup backup once under Strict Mode and updates the reminder", async () => {
    let finish!: (ok: boolean) => void;
    vi.mocked(autoBackupToTargetIfOverdue).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    vi.mocked(isBackupOverdue).mockReturnValue(true);
    onTestFinished(() => { vi.mocked(isBackupOverdue).mockReturnValue(false); });
    render(<StrictMode><App /></StrictMode>);
    expect(screen.getByText(/haven't backed up recently/i)).toBeInTheDocument();

    await act(async () => finish(true));

    expect(autoBackupToTargetIfOverdue).toHaveBeenCalledTimes(1);
    expect(canAutoImport).not.toHaveBeenCalled();
    expect(screen.queryByText(/haven't backed up recently/i)).not.toBeInTheDocument();
  });

  it("keeps planning usable when the fresh-device target probe rejects", async () => {
    vi.mocked(hasAnyLocalData).mockReturnValueOnce(false);
    vi.mocked(canAutoImport).mockRejectedValueOnce(new DOMException("denied", "SecurityError"));
    render(<App />);
    expect(await screen.findByTestId("plan-view")).toBeInTheDocument();
    expect(screen.queryByText(/We found a saved backup/i)).not.toBeInTheDocument();
  });

  it("offers to restore when the device has no local data but a backup is importable, and dismisses", async () => {
    const user = userEvent.setup();
    vi.mocked(hasAnyLocalData).mockReturnValueOnce(false);
    vi.mocked(canAutoImport).mockResolvedValueOnce(true);

    render(<App />);

    const banner = await screen.findByText(/We found a saved backup/i);
    expect(banner).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /dismiss restore offer/i }));
    expect(screen.queryByText(/We found a saved backup/i)).not.toBeInTheDocument();
  });

  it("restores and reloads when the user accepts the offer", async () => {
    const user = userEvent.setup();
    vi.mocked(hasAnyLocalData).mockReturnValueOnce(false);
    vi.mocked(canAutoImport).mockResolvedValueOnce(true);
    vi.mocked(restoreFromTarget).mockResolvedValueOnce({ ok: true, msg: "Restored" });
    const reload = stubLocationReload();

    render(<App />);

    await user.click(await screen.findByRole("button", { name: /^restore$/i }));

    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(restoreFromTarget).toHaveBeenCalledOnce();
  });

  it("does not stay busy when reading the stored backup throws", async () => {
    const user = userEvent.setup();
    vi.mocked(hasAnyLocalData).mockReturnValueOnce(false);
    vi.mocked(canAutoImport).mockResolvedValueOnce(true);
    vi.mocked(restoreFromTarget).mockRejectedValueOnce(new DOMException("denied", "SecurityError"));
    const reload = stubLocationReload();

    render(<App />);
    await user.click(await screen.findByRole("button", { name: /^restore$/i }));

    await waitFor(() => expect(screen.queryByText(/We found a saved backup/i)).not.toBeInTheDocument());
    expect(screen.queryByText(/Restoring/i)).not.toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });

  it("keeps the offer dismissed and does not reload when restore fails", async () => {
    const user = userEvent.setup();
    vi.mocked(hasAnyLocalData).mockReturnValueOnce(false);
    vi.mocked(canAutoImport).mockResolvedValueOnce(true);
    vi.mocked(restoreFromTarget).mockResolvedValueOnce({ ok: false, msg: "boom" });
    const reload = stubLocationReload();

    render(<App />);

    await user.click(await screen.findByRole("button", { name: /^restore$/i }));

    await waitFor(() => expect(restoreFromTarget).toHaveBeenCalledOnce());
    expect(reload).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.queryByText(/We found a saved backup/i)).not.toBeInTheDocument(),
    );
  });

  it("dismisses the backup-overdue reminder", async () => {
    const user = userEvent.setup();
    vi.mocked(isBackupOverdue).mockReturnValue(true);
    try {
      render(<App />);

      const banner = await screen.findByText(/haven't backed up recently/i);
      expect(banner).toBeInTheDocument();
      expect(banner.closest("[role=status]")).not.toBeNull();
      expect(screen.getByRole("button", { name: "Backup Now" }).className).toContain("focus-ring");

      await user.click(screen.getByRole("button", { name: "Dismiss backup reminder" }));
      expect(screen.queryByText(/haven't backed up recently/i)).not.toBeInTheDocument();
    } finally {
      vi.mocked(isBackupOverdue).mockReturnValue(false);
    }
  });
});
