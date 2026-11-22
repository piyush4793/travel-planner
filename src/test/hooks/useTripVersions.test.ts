import { act, renderHook } from "@testing-library/react";
import { afterEach } from "vitest";
import { describe, expect, it, vi } from "vitest";
import { useTripVersions } from "@/hooks/useTripVersions";
import { LS_KEYS } from "@/core/lsKeys";
import type { TripPlan } from "@/core/utils/tripPlans";

const stops = [{
  name: "Norway",
  plan: { duration: "1 day", days: [{ label: "Day 1 — Oslo", activities: ["Museum"] }], note: "", costPerPerson: "₹20K", costBasis: "couple" } as TripPlan,
}];

describe("persistent custom trip versions", () => {
  afterEach(() => vi.restoreAllMocks());
  it("keeps four versions without silently deleting any, then permits explicit updates", () => {
    const { result } = renderHook(() => useTripVersions("route", true));
    for (let i = 1; i <= 4; i++) {
      act(() => { expect(result.current.save(`Custom ${i}`, stops).ok).toBe(true); });
    }
    const first = result.current.versions[0];
    act(() => { expect(result.current.save("Fifth", stops).ok).toBe(false); });
    expect(result.current.versions).toHaveLength(4);
    act(() => { expect(result.current.save("Updated first", stops, first.id).ok).toBe(true); });
    expect(result.current.versions).toHaveLength(4);
    expect(result.current.versions.find((v) => v.id === first.id)?.name).toBe("Updated first");
  });

  it("persists selection, allows System Trip, and isolates routes across reopen", () => {
    const first = renderHook(() => useTripVersions("route", true));
    act(() => { first.result.current.save("Car-free", stops); });
    const id = first.result.current.active?.id;
    first.unmount();
    const reopened = renderHook(() => useTripVersions("route", true));
    expect(reopened.result.current.active?.id).toBe(id);
    act(() => { reopened.result.current.select(null); });
    expect(reopened.result.current.active).toBeNull();
    expect(renderHook(() => useTripVersions("another-route", true)).result.current.versions).toEqual([]);
  });

  it("deletes only an explicit version and resets its active selection", () => {
    const { result } = renderHook(() => useTripVersions("route", true));
    act(() => { result.current.save("Car-free", stops); });
    const id = result.current.active!.id;
    act(() => { result.current.remove(id); });
    expect(result.current.versions).toEqual([]);
    expect(result.current.active).toBeNull();
  });

  it("does not claim success or change in-memory state when persistence fails", () => {
    const { result } = renderHook(() => useTripVersions("route", true));
    const write = vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new Error("Quota exceeded"); });
    act(() => { expect(result.current.save("Unsaved", stops).ok).toBe(false); });
    expect(result.current.versions).toEqual([]);
    write.mockRestore();
  });

  it("rejects malformed storage, duplicate names, stale updates and gated writes", () => {
    localStorage.setItem(LS_KEYS.TRIP_VERSIONS, "null");
    const { result, rerender } = renderHook(({ enabled }) => useTripVersions("route", enabled), { initialProps: { enabled: true } });
    expect(result.current.versions).toEqual([]);
    act(() => { expect(result.current.save("Do not overwrite corruption", stops).ok).toBe(false); });
    expect(localStorage.getItem(LS_KEYS.TRIP_VERSIONS)).toBe("null");
    localStorage.removeItem(LS_KEYS.TRIP_VERSIONS);
    act(() => { expect(result.current.save("   ", stops).ok).toBe(false); });
    act(() => { result.current.save("Car-free", stops); });
    act(() => { expect(result.current.save("car-free", stops).ok).toBe(false); });
    act(() => { expect(result.current.save("Stale", stops, "missing").ok).toBe(false); });
    rerender({ enabled: false });
    expect(result.current.active).toBeNull();
    act(() => { expect(result.current.save("Blocked", stops).ok).toBe(false); });
  });

  it("renames inactive versions without changing selection and rejects stale renames", () => {
    const { result } = renderHook(() => useTripVersions("route", true));
    act(() => { result.current.save("First", stops); });
    const first = result.current.versions[0];
    act(() => { result.current.save("Second", stops); });
    const activeId = result.current.active?.id;
    act(() => { expect(result.current.rename(first.id, "Renamed", first.updatedAt).ok).toBe(true); });
    expect(result.current.active?.id).toBe(activeId);
    expect(result.current.versions[0].name).toBe("Renamed");
    act(() => { expect(result.current.rename(first.id, "Stale", first.updatedAt).ok).toBe(false); });
    act(() => { result.current.select(null); });
    const renamed = result.current.versions[0];
    act(() => { expect(result.current.rename(first.id, "Renamed again", renamed.updatedAt).ok).toBe(true); });
    expect(result.current.active).toBeNull();
    act(() => { expect(result.current.rename(first.id, "Second", result.current.versions[0].updatedAt).ok).toBe(false); });
    act(() => { expect(result.current.rename(first.id, " ", result.current.versions[0].updatedAt).ok).toBe(false); });
    act(() => { expect(result.current.rename("missing", "Deleted", first.updatedAt).ok).toBe(false); });
  });

  it("retains a mismatched structural fingerprint without invalidating every route", () => {
    const first = renderHook(() => useTripVersions("route", true));
    act(() => { first.result.current.save("Earlier settings", stops); });
    first.unmount();
    const store = JSON.parse(localStorage.getItem(LS_KEYS.TRIP_VERSIONS)!);
    store.routes[0].versions[0].structure = "00000000";
    localStorage.setItem(LS_KEYS.TRIP_VERSIONS, JSON.stringify(store));
    const { result } = renderHook(() => useTripVersions("route", true));
    expect(result.current.versions[0].name).toBe("Earlier settings");
    act(() => { expect(result.current.save("Current settings", stops).ok).toBe(true); });
    expect(result.current.versions).toHaveLength(2);
  });
});
