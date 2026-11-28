import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ItineraryCinematic from "@/components/country/ItineraryCinematic.tsx";
import { cleanJumpOptions, buildSingleCountryRoute } from "@/components/country/cinematic/engine.ts";
import type { TripPlan } from "@/core/utils/tripPlans.ts";
import type { Country } from "@/core/types.ts";
import type * as maplibregl from "maplibre-gl";

vi.mock("maplibre-gl", () => ({
  default: { Map: vi.fn(), Marker: vi.fn() },
  Map: vi.fn(),
  Marker: vi.fn(),
}));

// useBreakpoint → desktop; reduced-motion → false so the animated (control) path renders
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: query === "(min-width: 1024px)" || query === "(min-width: 768px)",
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

const plan: TripPlan = {
  duration: "5 days",
  costPerPerson: "₹1L",
  note: "Great trip",
  days: [
    { label: "Day 1 — Oslo", activities: ["Vigeland Park"] },
    { label: "Day 2 — Bergen", activities: ["Bryggen Wharf"] },
  ],
};

const country: Country = {
  name: "Norway",
  lat: 60.47,
  lng: 10.75,
  bestMonths: ["June"],
  budget: "₹1L",
  experiences: ["Fjords"],
};

function renderCinematic() {
  // No mainMapRef → map unavailable, but the header/footer controls still render.
  const route = buildSingleCountryRoute(plan, country, null, "India");
  const onClose = vi.fn();
  return { ...render(<ItineraryCinematic route={route} onClose={onClose} />), onClose };
}

describe("ItineraryCinematic controls", () => {
  afterEach(() => cleanup());

  it("renders skip and speed controls", () => {
    renderCinematic();
    expect(screen.getAllByLabelText("Skip to next stop").length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText("Back to previous stop").length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText(/Playback speed/).length).toBeGreaterThan(0);
  });

  it("previous-stop button is disabled before any stop is reached", () => {
    renderCinematic();
    // No map ref → animation never advances, so we're before the first stop.
    for (const btn of screen.getAllByLabelText("Back to previous stop")) {
      expect(btn).toBeDisabled();
    }
  });

  it("cycles playback speed 1× → 1.5× → 2× → 1×", async () => {
    const user = userEvent.setup();
    renderCinematic();
    const speedBtn = screen.getAllByLabelText(/Playback speed/)[0];

    expect(speedBtn).toHaveTextContent("1×");
    await user.click(speedBtn);
    expect(screen.getAllByLabelText(/Playback speed/)[0]).toHaveTextContent("1.5×");
    await user.click(screen.getAllByLabelText(/Playback speed/)[0]);
    expect(screen.getAllByLabelText(/Playback speed/)[0]).toHaveTextContent("2×");
    await user.click(screen.getAllByLabelText(/Playback speed/)[0]);
    expect(screen.getAllByLabelText(/Playback speed/)[0]).toHaveTextContent("1×");
  });

  it("skip button is clickable without throwing", async () => {
    const user = userEvent.setup();
    renderCinematic();
    const skipBtn = screen.getAllByLabelText("Skip to next stop")[0];
    await expect(user.click(skipBtn)).resolves.not.toThrow();
  });

  it("rapid multi-clicks on speed stay deterministic", async () => {
    const user = userEvent.setup();
    renderCinematic();
    const btn = () => screen.getAllByLabelText(/Playback speed/)[0];
    // 4 clicks from 1× → 1.5× → 2× → 1× → 1.5×
    await user.click(btn());
    await user.click(btn());
    await user.click(btn());
    await user.click(btn());
    expect(btn()).toHaveTextContent("1.5×");
  });

  it("rapid multi-clicks on skip do not throw", async () => {
    const user = userEvent.setup();
    renderCinematic();
    const skip = () => screen.getAllByLabelText("Skip to next stop")[0];
    await user.click(skip());
    await user.click(skip());
    await expect(user.click(skip())).resolves.not.toThrow();
  });

  it("closes on Escape", async () => {
    const user = userEvent.setup();
    const { onClose } = renderCinematic();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("restores focus to the trigger on unmount", () => {
    const trigger = document.createElement("button");
    document.body.appendChild(trigger);
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    const { unmount } = renderCinematic();
    unmount();

    expect(document.activeElement).toBe(trigger);
    document.body.removeChild(trigger);
  });

  it("renders a single playback control cluster (no header/footer duplication)", () => {
    renderCinematic();
    // Deduped to the footer bar only — one of each control, on every screen.
    expect(screen.getAllByLabelText("Skip to next stop")).toHaveLength(1);
    expect(screen.getAllByLabelText("Back to previous stop")).toHaveLength(1);
    expect(screen.getAllByLabelText(/Playback speed/)).toHaveLength(1);
  });
});

describe("ItineraryCinematic on-demand map", () => {
  afterEach(() => cleanup());

  function fakeMap() {
    const control = () => ({ disable: vi.fn(), enable: vi.fn() });
    const base: Record<string, unknown> = {
      dragPan: control(), scrollZoom: control(), doubleClickZoom: control(), touchZoomRotate: control(), keyboard: control(),
      getCenter: () => ({ lng: 0, lat: 0 }), getZoom: () => 2, getBearing: () => 0, getPitch: () => 0,
      isStyleLoaded: () => false, once: vi.fn(), on: vi.fn(), off: vi.fn(),
    };
    const map = new Proxy(base, { get: (t, k: string) => (k in t ? t[k] : (t[k] = vi.fn())) }) as unknown as maplibregl.Map;
    return { map, dragPanDisable: (base.dragPan as { disable: ReturnType<typeof vi.fn> }).disable };
  }

  it("waits for the map to finish loading before taking over the camera", async () => {
    const { map, dragPanDisable } = fakeMap();
    const ref = { current: map };
    const route = buildSingleCountryRoute(plan, country, null, "India");
    const view = render(<ItineraryCinematic route={route} mainMapRef={ref} mapReady={false} onClose={vi.fn()} />);
    await act(async () => { await vi.dynamicImportSettled(); });

    expect(screen.getAllByText(/Loading (the )?map…/).length).toBeGreaterThan(0);
    expect(dragPanDisable).not.toHaveBeenCalled();

    view.rerender(<ItineraryCinematic route={route} mainMapRef={ref} mapReady onClose={vi.fn()} />);
    expect(dragPanDisable).toHaveBeenCalledOnce();
    view.unmount();
  });

  it("explains an unavailable map runtime without taking over the camera", async () => {
    vi.doMock("maplibre-gl", () => { throw new Error("Runtime unavailable"); });
    const { map, dragPanDisable } = fakeMap();
    const route = buildSingleCountryRoute(plan, country, null, "India");
    const view = render(<ItineraryCinematic route={route} mainMapRef={{ current: map }} onClose={vi.fn()} />);
    try {
      await act(async () => { await vi.dynamicImportSettled(); });
      expect(screen.getByRole("status")).toHaveTextContent("Journey unavailable. Close and try again.");
      expect(dragPanDisable).not.toHaveBeenCalled();
    } finally {
      view.unmount();
      vi.doUnmock("maplibre-gl");
    }
  });
});

describe("cleanJumpOptions", () => {
  it("omits undefined bearing/pitch so jumpTo never receives NaN", () => {
    // Overview segment: only center + zoom → bearing/pitch must be absent.
    const out = cleanJumpOptions({ center: [10, 20], zoom: 1.8, duration: 1800 });
    expect(out).toEqual({ center: [10, 20], zoom: 1.8 });
    expect("bearing" in out).toBe(false);
    expect("pitch" in out).toBe(false);
  });

  it("keeps defined bearing/pitch and drops non-camera keys", () => {
    const out = cleanJumpOptions({ center: [1, 2], zoom: 9, bearing: 0, pitch: 40, duration: 1000 });
    expect(out).toEqual({ center: [1, 2], zoom: 9, bearing: 0, pitch: 40 });
    expect("duration" in out).toBe(false);
  });
});
