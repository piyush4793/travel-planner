import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Map as LibreMap } from "maplibre-gl";
import ItineraryCinematic from "@/components/country/ItineraryCinematic";
import { buildCinematicRoute, buildSingleCountryRoute, SRC_CURRENT, SRC_DONE, type CinematicRoute } from "@/components/country/cinematic/engine";
import { getWikiImage } from "@/utils/wikiImages";
import type { TransportType } from "@/core/utils/transport";

const markers = vi.hoisted(() => [] as Array<{
  element: HTMLElement;
  setLngLat: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
}>);

vi.mock("maplibre-gl", () => ({
  Marker: class {
    element: HTMLElement;
    constructor({ element }: { element: HTMLElement }) {
      this.element = element;
      markers.push(this);
    }
    setLngLat = vi.fn().mockReturnThis();
    addTo = vi.fn().mockReturnThis();
    getElement = () => this.element;
    remove = vi.fn();
  },
}));
vi.mock("@/utils/wikiImages", () => ({ getWikiImage: vi.fn() }));

function controlledMap({ styleLoaded = true, tilesLoaded = true, autoMove = true } = {}) {
  const listeners = new Map<string, Set<() => void>>();
  const sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>();
  const layers = new Set<string>();
  const emit = (event: string) => {
    const callbacks = [...(listeners.get(event) ?? [])];
    listeners.delete(event);
    callbacks.forEach((callback) => callback());
  };
  const control = () => ({ enable: vi.fn(), disable: vi.fn() });
  const camera = { center: { lng: 77, lat: 28 }, zoom: 3, pitch: 12, bearing: 25 };
  const map = {
    dragPan: control(), scrollZoom: control(), doubleClickZoom: control(),
    touchZoomRotate: control(), keyboard: control(),
    getCenter: () => camera.center,
    getZoom: () => camera.zoom,
    getPitch: () => camera.pitch,
    getBearing: () => camera.bearing,
    isStyleLoaded: vi.fn(() => styleLoaded),
    areTilesLoaded: vi.fn(() => tilesLoaded),
    once: vi.fn((event: string, callback: () => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(callback);
    }),
    off: vi.fn((event: string, callback: () => void) => listeners.get(event)?.delete(callback)),
    flyTo: vi.fn((_options: unknown) => {
      if (autoMove) setTimeout(() => emit("moveend"), 1);
    }),
    jumpTo: vi.fn(),
    getSource: vi.fn((id: string) => sources.get(id)),
    addSource: vi.fn((id: string) => sources.set(id, { setData: vi.fn() })),
    removeSource: vi.fn((id: string) => sources.delete(id)),
    getLayer: vi.fn((id: string) => layers.has(id)),
    addLayer: vi.fn(({ id }: { id: string }) => layers.add(id)),
    removeLayer: vi.fn((id: string) => layers.delete(id)),
    setPaintProperty: vi.fn(),
  };
  return {
    map, camera, emit, listeners, sources, layers,
    ref: { current: map as unknown as LibreMap },
  };
}

function journey({ origin = false, transport = "flight" as TransportType, secondDay = false } = {}): CinematicRoute {
  const osloDays = [
    { label: "Day 1 — Oslo", activities: ["Vigeland sculptures", "Harbour walk"], hotels: ["Harbour hotel"] },
    ...(secondDay ? [{ label: "Day 2 — Oslo", activities: ["Oslo museum"] }] : []),
  ];
  const route = buildCinematicRoute([
    {
      name: "Norway", center: [10.75, 59.9],
      plan: { duration: `${osloDays.length} days`, costPerPerson: "₹20K", note: "Carry a raincoat.", days: osloDays },
      cities: [{ name: "Oslo", lng: 10.75, lat: 59.9 }],
    },
    {
      name: "Sweden", center: [18.06, 59.3],
      plan: {
        duration: "1 day", costPerPerson: "₹20K", note: "Book the train ahead.",
        days: [{ label: "Day 1 — Stockholm", activities: ["Old town stroll"] }],
      },
      cities: [{ name: "Stockholm", lng: 18.06, lat: 59.3 }],
    },
  ], {
    title: "Norway → Sweden",
    plan: { duration: `${osloDays.length + 1} days`, costPerPerson: "₹40K", note: "Allow time between stops.", days: osloDays },
    origin: origin ? { city: "Delhi", label: "India", coords: [77.2, 28.6] } : null,
  });
  route.stops[0].transportToNext = { type: transport, label: `${transport} to Stockholm` };
  route.cityImages = { Oslo: ["Oslo waterfront", "Oslo skyline"], Stockholm: ["Stockholm skyline"] };
  route.comboCountries = [{ name: "Denmark", lat: 55.6, lng: 12.5 }];
  return route;
}

async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

async function renderJourney(element: Parameters<typeof render>[0]) {
  const view = render(element);
  await act(async () => { await vi.dynamicImportSettled(); });
  return view;
}

async function until(predicate: () => boolean, description: string, cap = 90000) {
  for (let elapsed = 0; elapsed < cap; elapsed += 250) {
    if (predicate()) return;
    await advance(250);
  }
  throw new Error(`Playback never reached ${description}: ${document.querySelector('[role="status"]')?.textContent}`);
}

function statusIncludes(text: string) {
  return Array.from(document.querySelectorAll('[role="status"]')).some((node) => node.textContent?.includes(text));
}

function atCity(name: string) {
  return Array.from(document.querySelectorAll("h3")).some((node) => node.textContent === name);
}

beforeEach(() => {
  vi.useFakeTimers();
  markers.length = 0;
  vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
    matches: query.startsWith("(min-width:"),
    media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })));
  // Keep the real animation engine, with a bounded 10fps clock instead of WebGL frames.
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    setTimeout(() => callback(Date.now()), 100));
  vi.mocked(getWikiImage).mockReset().mockResolvedValue(null);
});

afterEach(async () => {
  cleanup();
  await advance(500);
  vi.clearAllTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

// Instrumented DOM/animation playback needs more than Vitest's 5s wall-clock default.
describe("cinematic asynchronous playback", { timeout: 30000 }, () => {
  it("waits for native map readiness, style and tiles before revealing the itinerary", async () => {
    const fake = controlledMap({ styleLoaded: false, tilesLoaded: false });
    const route = journey();
    const view = await renderJourney(<ItineraryCinematic route={route} mainMapRef={fake.ref} mapReady={false} onClose={vi.fn()} />);
    expect(screen.getAllByText(/Loading (the )?map…/).length).toBeGreaterThan(0);
    await advance(1000);
    expect(fake.map.flyTo).not.toHaveBeenCalled();

    view.rerender(<ItineraryCinematic route={route} mainMapRef={fake.ref} mapReady onClose={vi.fn()} />);
    expect(fake.map.dragPan.disable).toHaveBeenCalledOnce();
    expect(fake.map.flyTo).not.toHaveBeenCalled();
    act(() => fake.emit("styledata"));
    await advance(100);
    expect(fake.listeners.get("idle")?.size).toBe(1);
    expect(getWikiImage).not.toHaveBeenCalled();
    act(() => fake.emit("idle"));
    fake.map.areTilesLoaded.mockReturnValue(true);
    await until(() => atCity("Oslo"), "first city");
    expect(getWikiImage).toHaveBeenCalledWith("Stockholm skyline");
    expect(screen.getByText("Stop 1 of 2")).toBeInTheDocument();
  });

  it("plays departure and return flights, pauses the camera, skips and replays without losing the original view", async () => {
    const fake = controlledMap();
    const onClose = vi.fn();
    const view = await renderJourney(<ItineraryCinematic route={journey({ origin: true })} mainMapRef={fake.ref} onClose={onClose} />);
    await until(() => statusIncludes("Delhi → Oslo"), "departure flight");
    await advance(1500);
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    const cameraFrames = fake.map.jumpTo.mock.calls.length;
    await advance(1800);
    expect(fake.map.jumpTo).toHaveBeenCalledTimes(cameraFrames);
    expect(atCity("Oslo")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));

    await until(() => !!screen.queryByText("Vigeland sculptures"), "first activity");
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    await advance(1200);
    expect(screen.queryByText("Harbour walk")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Skip to next stop" }));
    await until(() => atCity("Stockholm"), "second city");
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to previous stop" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Back to previous stop" }));
    await until(() => atCity("Oslo"), "replayed first city");
    expect(screen.getByRole("button", { name: "Back to previous stop" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Skip to next stop" }));
    await until(() => atCity("Stockholm"), "second city after replay");
    await until(() => atCity("Back in Delhi!"), "home landing");
    expect(statusIncludes("Trip complete!")).toBe(true);
    fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]);
    expect(onClose).toHaveBeenCalledOnce();
    view.unmount();
    expect(fake.map.flyTo).toHaveBeenLastCalledWith(expect.objectContaining(fake.camera));
    expect(fake.layers.size).toBe(0);
    expect(fake.sources.size).toBe(0);
    expect(markers.every((marker) => marker.remove.mock.calls.length > 0)).toBe(true);
    for (const control of [fake.map.dragPan, fake.map.scrollZoom, fake.map.doubleClickZoom, fake.map.touchZoomRotate, fake.map.keyboard]) {
      expect(control.enable).toHaveBeenCalled();
    }
  });

  it.each<TransportType>(["train", "drive", "bus", "ferry", "cable-car"])(
    "follows a %s connection to its real destination and completes without an international home arc",
    async (transport) => {
      const fake = controlledMap();
      const route = journey({ transport });
      await renderJourney(<ItineraryCinematic route={route} mainMapRef={fake.ref} onClose={vi.fn()} />);
      await until(() => atCity("Oslo"), "first city");
      expect(screen.getByText(`Next: ${transport} to Stockholm`, { exact: false })).toBeInTheDocument();
      await until(() => statusIncludes("Oslo → Stockholm"), "intercity transit");
      const start = fake.map.jumpTo.mock.calls.length;
      await until(() => atCity("Stockholm"), "destination");
      const frames = fake.map.jumpTo.mock.calls.slice(start).map(([camera]) => camera as { center: number[] });
      expect(frames.length).toBeGreaterThan(3);
      expect(frames.at(-1)?.center[0]).toBeCloseTo(route.stops[1].coords[0], 5);
      expect(frames.at(-1)?.center[1]).toBeCloseTo(route.stops[1].coords[1], 5);
      expect(screen.getByText("Stop 2 of 2")).toBeInTheDocument();
      await until(() => !!screen.queryByText("Old town stroll"), "destination activity");
      await until(() => atCity("Trip complete!"), "completion");
      expect(fake.map.flyTo).toHaveBeenLastCalledWith(expect.objectContaining({
        center: route.stops[1].coords, pitch: 0, bearing: 0,
      }));
    },
  );

  it("reveals successive days and hotels, rotates real photos, and removes failed images", async () => {
    vi.mocked(getWikiImage).mockImplementation(async (query) => `https://images.example/${query.replace(/ /g, "-")}.jpg`);
    const fake = controlledMap();
    await renderJourney(<ItineraryCinematic route={journey({ secondDay: true })} mainMapRef={fake.ref} onClose={vi.fn()} />);
    await until(() => !!screen.queryByText("Harbour hotel", { exact: false }), "hotel reveal");
    const photos = Array.from(document.querySelectorAll("img"));
    expect(photos).toHaveLength(2);
    const firstLayer = photos[0].parentElement!;
    const secondLayer = photos[1].parentElement!;
    expect(firstLayer.style.opacity).toBe("1");
    await until(() => secondLayer.style.opacity === "1", "slideshow advance");
    fireEvent.error(photos[0]);
    expect(document.querySelectorAll("img")).toHaveLength(1);
    expect(document.querySelector("img")).toHaveAttribute("src", photos[1].src);
    await until(() => !!screen.queryByText("Oslo museum"), "next day's itinerary");
    expect(screen.getByText("· Day 2/2")).toBeInTheDocument();
    expect(screen.queryByText("Vigeland sculptures")).not.toBeInTheDocument();
  });

  it("continues after missing style, camera and tile events time out rather than hanging", async () => {
    const fake = controlledMap({ styleLoaded: false, tilesLoaded: false, autoMove: false });
    vi.mocked(getWikiImage).mockImplementation(() => new Promise(() => {}));
    await renderJourney(<ItineraryCinematic route={journey()} mainMapRef={fake.ref} onClose={vi.fn()} />);
    await advance(7900);
    expect(fake.map.addSource).not.toHaveBeenCalled();
    await until(() => atCity("Oslo"), "timeout fallback", 30000);
    expect(document.querySelectorAll("img")).toHaveLength(0);
    await until(() => !!screen.queryByText("Vigeland sculptures"), "activity after photo timeout");
  });

  it("plays a single-country journey on a phone and releases an in-flight animation when closed", async () => {
    vi.mocked(window.matchMedia).mockImplementation((query) => ({
      matches: false, media: query, onchange: null,
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
      addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
    }));
    const fake = controlledMap();
    const trigger = document.createElement("button");
    trigger.textContent = "Launch cinematic";
    document.body.appendChild(trigger);
    trigger.focus();
    const route = buildSingleCountryRoute({
      duration: "1 day", costPerPerson: "₹20K", note: "Carry a raincoat.",
      days: [{ label: "Day 1 — Oslo", activities: ["Vigeland sculptures"] }],
    }, {
      name: "Norway", lat: 59.9, lng: 10.75, bestMonths: ["June"],
      budget: "₹20K", experiences: [], cities: [{ name: "Oslo", lat: 59.9, lng: 10.75 }],
    }, null, "India");
    const onClose = vi.fn();
    const view = await renderJourney(<ItineraryCinematic route={route} mainMapRef={fake.ref} onClose={onClose} />);
    expect(screen.getByRole("heading", { name: "Norway" })).toBeInTheDocument();
    await until(() => statusIncludes("New Delhi → Oslo"), "single-country flight");
    await advance(1500);
    expect(fake.map.jumpTo.mock.calls.length).toBeGreaterThan(0);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
    view.unmount();
    expect(trigger).toHaveFocus();
    const frames = fake.map.jumpTo.mock.calls.length;
    await advance(10000);
    expect(fake.map.jumpTo).toHaveBeenCalledTimes(frames);
    expect(fake.map.flyTo).toHaveBeenLastCalledWith(expect.objectContaining(fake.camera));
    expect(markers.every((marker) => marker.remove.mock.calls.length > 0)).toBe(true);
    trigger.remove();
  });

  it.each(["moveend", "idle"])("aborts an outstanding %s wait on unmount and never resumes the removed journey", async (event) => {
    const fake = controlledMap({ autoMove: false, tilesLoaded: false });
    const view = await renderJourney(<ItineraryCinematic route={journey()} mainMapRef={fake.ref} onClose={vi.fn()} />);
    if (event === "idle") {
      act(() => fake.emit("moveend"));
      await advance(1);
    }
    expect(fake.listeners.get(event)?.size).toBe(1);
    view.unmount();
    expect(fake.listeners.get(event)?.size).toBe(0);
    const flights = fake.map.flyTo.mock.calls.length;
    const frames = fake.map.jumpTo.mock.calls.length;
    await advance(12000);
    expect(fake.map.flyTo).toHaveBeenCalledTimes(flights);
    expect(fake.map.jumpTo).toHaveBeenCalledTimes(frames);
    expect(fake.sources.size).toBe(0);
    expect(markers.every((marker) => marker.remove.mock.calls.length > 0)).toBe(true);
  });

  it("keeps the itinerary usable if the map style refuses route layers", async () => {
    const fake = controlledMap();
    fake.map.addSource.mockImplementation(() => { throw new Error("Style replaced"); });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await renderJourney(<ItineraryCinematic route={journey()} mainMapRef={fake.ref} onClose={vi.fn()} />);
    await until(() => atCity("Stockholm"), "city despite unavailable layers");
    expect(errors).toHaveBeenCalledWith("[Cinematic] layer error:", expect.any(Error));
    await until(() => atCity("Trip complete!"), "fallback completion");
  });

  it("reports an unmappable route without starting playback and restores the map on close", async () => {
    const fake = controlledMap();
    const route = journey();
    route.stops = [];
    delete route.comboCountries;
    const onClose = vi.fn();
    const view = await renderJourney(<ItineraryCinematic route={route} mainMapRef={fake.ref} onClose={onClose} />);
    expect(statusIncludes("No city data")).toBe(true);
    expect(screen.getByRole("button", { name: "Back to previous stop" })).toBeDisabled();
    expect(fake.map.flyTo).not.toHaveBeenCalled();
    expect(markers).toHaveLength(0);
    fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]);
    expect(onClose).toHaveBeenCalledOnce();
    view.unmount();
    expect(fake.map.flyTo).toHaveBeenLastCalledWith(expect.objectContaining(fake.camera));
    expect(fake.sources.size).toBe(0);
  });

  it("clears retained map routes and completes with missing photos, an empty day and no authored transport", async () => {
    const fake = controlledMap();
    const retainedDone = { setData: vi.fn() };
    const retainedCurrent = { setData: vi.fn() };
    fake.sources.set(SRC_DONE, retainedDone);
    fake.sources.set(SRC_CURRENT, retainedCurrent);
    const route = journey();
    delete route.comboCountries;
    route.cityImages = {};
    route.stops[0].days[0] = { label: "Day 1 — Oslo", activities: [] };
    delete route.stops[0].transportToNext;
    await renderJourney(<ItineraryCinematic route={route} mainMapRef={fake.ref} onClose={vi.fn()} />);
    expect(retainedDone.setData).toHaveBeenCalledWith({ type: "FeatureCollection", features: [] });
    expect(retainedCurrent.setData).toHaveBeenCalledWith({ type: "FeatureCollection", features: [] });
    await until(() => atCity("Oslo"), "empty first day");
    expect(getWikiImage).not.toHaveBeenCalled();
    expect(document.querySelectorAll("img")).toHaveLength(0);
    expect(screen.queryByText(/Next:/)).not.toBeInTheDocument();
    await until(() => statusIncludes("Oslo → Stockholm"), "fallback road connection");
    await until(() => atCity("Stockholm"), "arrival without authored transport");
    await until(() => !!screen.queryByText("Old town stroll"), "remaining day's activity");
    await until(() => atCity("Trip complete!"), "partial-data completion");
    expect(retainedDone.setData.mock.calls.some(([data]) => data.features.length > 0)).toBe(true);
  });

  it.each(["style", "photos", "transit", "return"] as const)(
    "does not revive a closed journey when its pending %s work finishes",
    async (stage) => {
      const fake = controlledMap({ styleLoaded: stage !== "style" });
      let finishPhoto: ((url: string) => void) | undefined;
      if (stage === "photos") {
        const pending = new Promise<string>((resolve) => { finishPhoto = resolve; });
        vi.mocked(getWikiImage).mockReturnValue(pending);
      }
      const view = await renderJourney(<ItineraryCinematic
        route={journey({ origin: stage === "return" })}
        mainMapRef={fake.ref} onClose={vi.fn()}
      />);
      if (stage === "photos") {
        await until(() => statusIncludes("Loading city photos"), "pending photos");
        expect(getWikiImage).toHaveBeenCalled();
      } else if (stage === "transit" || stage === "return") {
        await until(() => statusIncludes(stage === "transit" ? "Oslo → Stockholm" : "Stockholm → Delhi"), "vehicle departure");
        const before = fake.map.jumpTo.mock.calls.length;
        await advance(1500);
        expect(fake.map.jumpTo.mock.calls.length).toBeGreaterThan(before);
      } else {
        expect(fake.map.addSource).not.toHaveBeenCalled();
      }
      view.unmount();
      const flights = fake.map.flyTo.mock.calls.length;
      const frames = fake.map.jumpTo.mock.calls.length;
      const createdMarkers = markers.length;
      act(() => {
        fake.emit("styledata");
        finishPhoto?.("https://images.example/late.jpg");
      });
      await advance(12000);
      expect(fake.map.flyTo).toHaveBeenCalledTimes(flights);
      expect(fake.map.jumpTo).toHaveBeenCalledTimes(frames);
      expect(markers).toHaveLength(createdMarkers);
      expect(markers.every((marker) => marker.remove.mock.calls.length > 0)).toBe(true);
      expect(fake.sources.size).toBe(0);
      expect(document.querySelector("img")).toBeNull();
      expect(screen.queryByRole("heading", { name: "Trip complete!" })).not.toBeInTheDocument();
    },
  );
});
