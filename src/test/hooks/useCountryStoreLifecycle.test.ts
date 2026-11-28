import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useCountryStore } from "@/hooks/useCountryStore";

const { loadCountry } = vi.hoisted(() => ({ loadCountry: vi.fn() }));

vi.mock("@/data/consolidatedCountry", () => ({ loadConsolidatedCountry: loadCountry }));
vi.mock("../../../data/rules/index.json", () => ({
  default: Array.from({ length: 12 }, (_, i) => ({
    name: `Seed ${i}`, lat: i, lng: i, region: "Europe",
    inSeed: true, hasItinerary: true, recDays: 3, maxDays: 5,
  })),
}));

describe("useCountryStore enrichment lifecycle", () => {
  beforeEach(() => {
    localStorage.clear();
    loadCountry.mockReset().mockResolvedValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("yields between idle batches and prevents a queued batch from loading after unmount", async () => {
    const callbacks: (() => void)[] = [];
    const cancel = vi.fn();
    vi.stubGlobal("requestIdleCallback", (callback: () => void) => callbacks.push(callback));
    vi.stubGlobal("cancelIdleCallback", cancel);
    const hook = renderHook(() => useCountryStore());
    expect(loadCountry).not.toHaveBeenCalled();

    await act(async () => callbacks[0]());
    expect(loadCountry.mock.calls.length).toBeGreaterThan(0);
    expect(loadCountry.mock.calls.length).toBeLessThan(12);
    expect(callbacks).toHaveLength(2);
    const loaded = loadCountry.mock.calls.length;
    hook.unmount();

    expect(cancel).toHaveBeenCalledWith(2);
    await act(async () => callbacks[1]());
    expect(loadCountry).toHaveBeenCalledTimes(loaded);
  });

  it("does not schedule another batch when an in-flight batch resolves after unmount", async () => {
    const callbacks: (() => void)[] = [];
    const resolveLoads: (() => void)[] = [];
    vi.stubGlobal("requestIdleCallback", (callback: () => void) => callbacks.push(callback));
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    loadCountry.mockImplementation(() => new Promise<null>((resolve) => {
      resolveLoads.push(() => resolve(null));
    }));
    const hook = renderHook(() => useCountryStore());
    act(() => callbacks[0]());
    expect(resolveLoads.length).toBeGreaterThan(0);
    hook.unmount();

    await act(async () => resolveLoads.forEach((resolve) => resolve()));

    expect(callbacks).toHaveLength(1);
  });

  it("finishes timer-fallback batches without leaving scheduled work behind", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", undefined);
    const hook = renderHook(() => useCountryStore());
    expect(loadCountry).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTimeAsync(50));
    expect(loadCountry.mock.calls.length).toBeGreaterThan(0);
    expect(loadCountry.mock.calls.length).toBeLessThan(12);
    await act(async () => vi.advanceTimersByTimeAsync(50));

    expect(loadCountry).toHaveBeenCalledTimes(12);
    expect(hook.result.current.allCountries).toHaveLength(12);
    hook.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
