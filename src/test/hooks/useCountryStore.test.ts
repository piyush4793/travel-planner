import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { LS_KEYS } from "@/core/lsKeys.ts";

const { loadConsolidatedCountryMock } = vi.hoisted(() => ({
  loadConsolidatedCountryMock: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/data/consolidatedCountry.ts", () => ({
  loadConsolidatedCountry: loadConsolidatedCountryMock,
}));

import { useCountryStore } from "@/hooks/useCountryStore.ts";
import type { Country } from "@/core/types.ts";

async function renderCountryStore() {
  const hook = renderHook(() => useCountryStore());
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  return hook;
}

describe("useCountryStore — recents (implicit My List)", () => {
  beforeEach(() => {
    localStorage.clear();
    loadConsolidatedCountryMock.mockReset().mockResolvedValue(null);
  });

  afterEach(() => vi.unstubAllGlobals());

  it("cleans malformed, empty and duplicate persisted recents without losing valid destinations", async () => {
    localStorage.setItem(LS_KEYS.MY_LIST, JSON.stringify(["Brazil", null, 42, "", "Brazil", "Japan"]));
    const { result } = await renderCountryStore();

    expect(result.current.recents).toEqual(["Brazil", "Japan"]);
    expect(result.current.myListNames).toEqual(["Brazil", "Japan"]);
    expect(JSON.parse(localStorage.getItem(LS_KEYS.MY_LIST)!)).toEqual(["Brazil", "Japan"]);
  });

  it("upgrades an unedited catalog stub without rewriting its persisted content", async () => {
    const stub: Country = {
      name: "Brazil", lat: -14, lng: -51, region: "Americas",
      budget: "", experiences: [], bestMonths: [], cities: [],
    };
    localStorage.setItem(LS_KEYS.CUSTOMS, JSON.stringify([stub]));
    localStorage.setItem(LS_KEYS.MY_LIST, JSON.stringify(["Brazil"]));
    loadConsolidatedCountryMock.mockImplementation(async (name: string) => name === "Brazil"
      ? { ...stub, budget: "₹1L", experiences: ["Nature"], bestMonths: ["May"] }
      : null);
    const { result } = await renderCountryStore();

    expect(result.current.myListCountries[0]?.experiences).toEqual(["Nature"]);
    expect(result.current.allCountries.find((c) => c.name === "Brazil")?.budget).toBe("₹1L");
    expect(JSON.parse(localStorage.getItem(LS_KEYS.CUSTOMS)!)).toEqual([stub]);
  });

  it.each([
    ["Canada", { experiences: ["My favourite walk"] }],
    ["Spain", { budget: "My own estimate" }],
    ["Germany", { bestMonths: ["June"] }],
    ["Australia", { notes: "Private planning note" }],
    ["Mexico", { cities: [{ name: "My chosen place", lat: 1, lng: 2 }] }],
  ] as const)("preserves authored %s data while enriching recents", async (name, edits) => {
    const custom = {
      name, lat: 1, lng: 2, region: "Americas",
      budget: "", experiences: [], bestMonths: [], cities: [], ...edits,
    };
    localStorage.setItem(LS_KEYS.CUSTOMS, JSON.stringify([custom]));
    localStorage.setItem(LS_KEYS.MY_LIST, JSON.stringify([name]));
    loadConsolidatedCountryMock.mockImplementation(async (requested: string) => requested === name
      ? { name, lat: 1, lng: 2, region: "Americas", budget: "Rule estimate", experiences: ["Rule focus"] }
      : null);
    const { result } = await renderCountryStore();

    expect(result.current.myListCountries[0]).toEqual(custom);
    expect(result.current.allCountries.find((c) => c.name === name)).toEqual(custom);
    expect(JSON.parse(localStorage.getItem(LS_KEYS.CUSTOMS)!)).toEqual([custom]);
  });

  it("clears a note without deleting the country or other authored fields", async () => {
    const custom: Country = {
      name: "Thailand", lat: 15, lng: 100, region: "Asia",
      budget: "Personal estimate", bestMonths: [], experiences: ["Food"], notes: "Old note",
    };
    localStorage.setItem(LS_KEYS.CUSTOMS, JSON.stringify([custom]));
    const { result } = await renderCountryStore();

    act(() => result.current.updateNotes("Thailand", "   "));

    expect(result.current.allCountries.find((c) => c.name === "Thailand")).toEqual({
      ...custom, notes: undefined,
    });
    expect(JSON.parse(localStorage.getItem(LS_KEYS.CUSTOMS)!)).toEqual([
      { name: "Thailand", lat: 15, lng: 100, region: "Asia", budget: "Personal estimate", bestMonths: [], experiences: ["Food"] },
    ]);
  });

  it("reuses enriched rules after remount and cancels queued idle work on teardown", async () => {
    const callbacks: (() => void)[] = [];
    const cancel = vi.fn();
    vi.stubGlobal("requestIdleCallback", (callback: () => void) => callbacks.push(callback));
    vi.stubGlobal("cancelIdleCallback", cancel);
    loadConsolidatedCountryMock.mockImplementation(async (name: string) => name === "Italy"
      ? { name, lat: 42, lng: 12, region: "Europe", budget: "₹2L", experiences: ["History"] }
      : null);
    const first = await renderCountryStore();
    expect(loadConsolidatedCountryMock).not.toHaveBeenCalled();
    await act(async () => callbacks[0]());
    expect(first.result.current.allCountries.find((c) => c.name === "Italy")?.experiences).toEqual(["History"]);
    first.unmount();
    expect(cancel).toHaveBeenCalledWith(1);

    loadConsolidatedCountryMock.mockClear();
    const second = await renderCountryStore();
    await act(async () => callbacks[1]());
    expect(second.result.current.allCountries.find((c) => c.name === "Italy")?.budget).toBe("₹2L");
    expect(loadConsolidatedCountryMock).not.toHaveBeenCalledWith("Italy");
    second.unmount();
    loadConsolidatedCountryMock.mockClear();
    await act(async () => callbacks[1]());
    expect(loadConsolidatedCountryMock).not.toHaveBeenCalled();
  });

  it("starts with an empty My List for a fresh user (recents ledger)", async () => {
    const { result } = await renderCountryStore();
    expect(result.current.myListCountries).toEqual([]);
    expect(result.current.myListNames).toEqual([]);
  });

  it("recordPlanned prepends destinations most-recent-first, deduped, and persists", async () => {
    const { result } = await renderCountryStore();

    act(() => { result.current.recordPlanned(["Japan"]); });
    act(() => { result.current.recordPlanned(["Thailand", "France"]); });
    // Re-planning Japan moves it back to the front without duplicating.
    act(() => { result.current.recordPlanned(["Japan"]); });

    expect(result.current.myListNames).toEqual(["Japan", "Thailand", "France"]);
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem(LS_KEYS.MY_LIST) ?? "[]")).toEqual([
        "Japan", "Thailand", "France",
      ]);
    });
  });

  it("caps the recents ledger at its maximum length", async () => {
    const { result } = await renderCountryStore();
    const many = Array.from({ length: 30 }, (_, i) => `Dest-${i}`);

    act(() => { result.current.recordPlanned(many); });

    // The raw ledger is capped at 24, most-recent (first-passed) retained.
    expect(result.current.recents.length).toBe(24);
    expect(result.current.recents[0]).toBe("Dest-0");
    expect(result.current.recents).not.toContain("Dest-24");
  });

  it("loads a legacy persisted MY_LIST array as the initial recents order", async () => {
    localStorage.setItem(LS_KEYS.MY_LIST, JSON.stringify(["Brazil", "Japan"]));
    const { result } = await renderCountryStore();

    expect(result.current.myListNames).toEqual(["Brazil", "Japan"]);
  });

  it("surfaces recents names that lack a seed/custom entry via a catalog stub", async () => {
    localStorage.setItem(LS_KEYS.MY_LIST, JSON.stringify(["Brazil"]));
    const { result } = await renderCountryStore();

    const brazil = result.current.myListCountries.find((c) => c.name === "Brazil");
    expect(brazil).toBeDefined();
    expect(brazil?.name).toBe("Brazil");
  });

  it("updateNotes updates notes on an existing country", async () => {
    const { result } = await renderCountryStore();

    act(() => {
      result.current.updateNotes("France", "  Great for food tours  ");
    });

    expect(result.current.allCountries.find((c) => c.name === "France")?.notes).toBe("Great for food tours");
    await waitFor(() => {
      const customs = JSON.parse(localStorage.getItem(LS_KEYS.CUSTOMS) ?? "[]") as Country[];
      expect(customs.find((c) => c.name === "France")?.notes).toBe("Great for food tours");
    });
  });

  it("reload re-reads recents from localStorage", async () => {
    const { result } = await renderCountryStore();
    expect(result.current.myListNames).toEqual([]);

    localStorage.setItem(LS_KEYS.MY_LIST, JSON.stringify(["Japan"]));
    act(() => { result.current.reload(); });

    expect(result.current.myListNames).toEqual(["Japan"]);
  });

  it("enriches a non-seed recents country (India) with rule-backed data", async () => {
    loadConsolidatedCountryMock.mockImplementation(async (name: string) => {
      if (name === "India") {
        return {
          name: "India",
          lat: 20,
          lng: 78,
          region: "Asia",
          bestMonths: ["November", "December"],
          budget: "₹1L–₹2L",
          experiences: ["Taj Mahal", "Street food", "Backwaters"],
        };
      }
      return null;
    });

    const { result } = await renderCountryStore();
    act(() => { result.current.recordPlanned(["India"]); });

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const india = result.current.myListCountries.find((c) => c.name === "India");
    expect(india).toBeDefined();
    expect(india?.experiences).toEqual(["Taj Mahal", "Street food", "Backwaters"]);
    expect(india?.budget).toBe("₹1L–₹2L");
    expect(india?.bestMonths).toContain("November");

    loadConsolidatedCountryMock.mockResolvedValue(null);
  });

  it("enriches seed countries in the background and exposes them via allCountries", async () => {
    loadConsolidatedCountryMock.mockImplementation(async (name: string) => {
      if (name === "Japan") {
        return {
          name: "Japan",
          lat: 36,
          lng: 138,
          region: "Asia",
          bestMonths: ["April", "October"],
          budget: "₹2L–₹3L",
          experiences: ["Temples", "Food"],
        };
      }
      return null;
    });

    const { result } = await renderCountryStore();
    await waitFor(() => {
      const japan = result.current.allCountries.find((c) => c.name === "Japan");
      expect(japan?.experiences).toContain("Temples");
    });

    loadConsolidatedCountryMock.mockResolvedValue(null);
  });

  it("resolves a manifest-only recents name absent from the world catalog", async () => {
    // Antarctica is rule-backed (manifest) but intentionally absent from the
    // sovereign world catalog — the store must fall back to the manifest stub.
    localStorage.setItem(LS_KEYS.MY_LIST, JSON.stringify(["Antarctica"]));
    const { result } = await renderCountryStore();

    expect(result.current.myListNames).toContain("Antarctica");
    expect(result.current.myListCountries.some((c) => c.name === "Antarctica")).toBe(true);
  });

  it("recordPlanned ignores empty and whitespace-only names", async () => {
    const { result } = await renderCountryStore();
    act(() => { result.current.recordPlanned(["   ", ""]); });
    expect(result.current.recents).toEqual([]);
  });

  it("updateNotes persists a note onto a catalog country and reload rehydrates it", async () => {
    const { result } = await renderCountryStore();
    act(() => { result.current.updateNotes("Japan", "  visa on arrival  "); });

    await waitFor(() => {
      const japan = result.current.allCountries.find((c) => c.name === "Japan");
      expect(japan?.notes).toBe("visa on arrival");
    });

    const persisted = JSON.parse(localStorage.getItem(LS_KEYS.CUSTOMS) ?? "[]") as Country[];
    expect(persisted.find((c) => c.name === "Japan")?.notes).toBe("visa on arrival");

    act(() => { result.current.reload(); });
    await waitFor(() => {
      const japan = result.current.allCountries.find((c) => c.name === "Japan");
      expect(japan?.notes).toBe("visa on arrival");
    });
  });

  it("updateNotes is a no-op for an unknown destination", async () => {
    const { result } = await renderCountryStore();
    act(() => { result.current.updateNotes("Nowhereland", "hello"); });
    const persisted = JSON.parse(localStorage.getItem(LS_KEYS.CUSTOMS) ?? "[]") as Country[];
    expect(persisted.some((c) => c.name === "Nowhereland")).toBe(false);
  });
});
