import { useCallback, useEffect, useState } from "react";
import { LS_KEYS } from "@/core/lsKeys";
import { getStorageAdapter, loadLS, saveLS } from "@/core/storage";
import { isTripVersionStore, type TripVersionStore } from "@/core/utils/tripVersions";
import { isRefinementStops, MAX_CUSTOM_TRIPS, tripStructure, type RefinementStop, type VersionWriteResult } from "@/core/utils/tripRefinement";

function readStore(): TripVersionStore {
  return loadLS<TripVersionStore>(LS_KEYS.TRIP_VERSIONS, { schemaVersion: 1, routes: [] }, isTripVersionStore);
}

export function useTripVersions(routeKey: string, enabled: boolean) {
  const [store, setStore] = useState(readStore);
  useEffect(() => {
    const reload = () => setStore(readStore());
    window.addEventListener("storage", reload);
    window.addEventListener("trip-versions-change", reload);
    return () => {
      window.removeEventListener("storage", reload);
      window.removeEventListener("trip-versions-change", reload);
    };
  }, []);
  const bucket = store.routes.find((r) => r.routeKey === routeKey);
  const versions = bucket?.versions ?? [];
  const active = enabled ? versions.find((v) => v.id === bucket?.activeId) ?? null : null;

  const write = useCallback((update: (store: TripVersionStore) => TripVersionStore | string): VersionWriteResult => {
    if (!enabled) return { ok: false, error: "Trip refinement is not available." };
    const raw = getStorageAdapter().getItem(LS_KEYS.TRIP_VERSIONS);
    if (raw !== null) {
      try {
        if (!isTripVersionStore(JSON.parse(raw))) return { ok: false, error: "Stored custom trips are unreadable. Export a full backup before restoring valid custom-trip data; existing data has not been overwritten." };
      } catch {
        return { ok: false, error: "Stored custom trips are unreadable. Export a full backup before restoring valid custom-trip data; existing data has not been overwritten." };
      }
    }
    const fresh = readStore();
    const next = update(fresh);
    if (typeof next === "string") return { ok: false, error: next };
    if (JSON.stringify(next).length > 2_000_000) return { ok: false, error: "Custom trip storage is full. Back up your trips and delete an unused version." };
    if (!isTripVersionStore(next)) return { ok: false, error: "This itinerary cannot be saved safely. Try a smaller, valid response." };
    if (!saveLS(LS_KEYS.TRIP_VERSIONS, next) || JSON.stringify(loadLS<unknown>(LS_KEYS.TRIP_VERSIONS, null)) !== JSON.stringify(next)) return { ok: false, error: "Could not save this trip. Browser storage may be full or unavailable. Your changes remain in the preview." };
    setStore(next);
    window.dispatchEvent(new Event("trip-versions-change"));
    return { ok: true };
  }, [enabled]);

  const save = useCallback((name: string, stops: RefinementStop[], replaceId?: string, expectedUpdatedAt?: string): VersionWriteResult => write((fresh) => {
    const cleanName = name.trim();
    if (!cleanName || cleanName.length > 60) return "Choose a version name between 1 and 60 characters.";
    if (!isRefinementStops(stops)) return "The itinerary is not valid.";
    const current = fresh.routes.find((r) => r.routeKey === routeKey) ?? { routeKey, activeId: null, versions: [] };
    const previous = current.versions.find((v) => v.id === replaceId);
    if (replaceId && !previous) return "This version was deleted. Save as a new version instead.";
    if (previous && expectedUpdatedAt && previous.updatedAt !== expectedUpdatedAt) return "This version changed in another tab. Close this preview and start from the updated version.";
    if (!replaceId && current.versions.length >= MAX_CUSTOM_TRIPS) return "You already have four custom versions. Update the selected custom version or delete an unused one.";
    if (current.versions.some((v) => v.id !== replaceId && v.name.toLowerCase() === cleanName.toLowerCase())) return "A version with this name already exists. Choose another name.";
    const now = new Date(Math.max(Date.now(), previous ? Date.parse(previous.updatedAt) + 1 : 0)).toISOString();
    const version = { id: replaceId ?? crypto.randomUUID(), name: cleanName, createdAt: previous?.createdAt ?? now, updatedAt: now, structure: tripStructure(stops), stops };
    const next = { ...current, activeId: version.id, versions: previous ? current.versions.map((v) => v.id === previous.id ? version : v) : [...current.versions, version] };
    return { schemaVersion: 1, routes: [...fresh.routes.filter((r) => r.routeKey !== routeKey), next] };
  }), [routeKey, write]);

  const rename = useCallback((id: string, name: string, expectedUpdatedAt: string) => write((fresh) => {
    const cleanName = name.trim();
    if (!cleanName || cleanName.length > 60) return "Choose a version name between 1 and 60 characters.";
    const current = fresh.routes.find((r) => r.routeKey === routeKey);
    const previous = current?.versions.find((v) => v.id === id);
    if (!current || !previous) return "This version was deleted.";
    if (previous.updatedAt !== expectedUpdatedAt) return "This version changed in another tab. Reopen Manage versions before renaming.";
    if (current.versions.some((v) => v.id !== id && v.name.toLowerCase() === cleanName.toLowerCase())) return "A version with this name already exists. Choose another name.";
    const updatedAt = new Date(Math.max(Date.now(), Date.parse(previous.updatedAt) + 1)).toISOString();
    return { ...fresh, routes: fresh.routes.map((r) => r === current ? { ...r, versions: r.versions.map((v) => v.id === id ? { ...v, name: cleanName, updatedAt } : v) } : r) };
  }), [routeKey, write]);

  const select = useCallback((id: string | null) => write((fresh) => {
    const current = fresh.routes.find((r) => r.routeKey === routeKey);
    if (!current) return id === null ? fresh : "This version is no longer available.";
    if (id !== null && !current.versions.some((v) => v.id === id)) return "This version is no longer available.";
    return { ...fresh, routes: fresh.routes.map((r) => r.routeKey === routeKey ? { ...r, activeId: id } : r) };
  }), [routeKey, write]);

  const remove = useCallback((id: string) => write((fresh) => ({
    ...fresh,
    routes: fresh.routes.map((r) => r.routeKey === routeKey ? { ...r, activeId: r.activeId === id ? null : r.activeId, versions: r.versions.filter((v) => v.id !== id) } : r),
  })), [routeKey, write]);

  return { versions, active, save, rename, select, remove };
}
