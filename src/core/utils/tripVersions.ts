import { isRefinementStops, MAX_CUSTOM_TRIPS, tripStructure, type RefinementStop } from "./tripRefinement";

export type CustomTripVersion = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  structure: string;
  stops: RefinementStop[];
};
export type TripVersionBucket = { routeKey: string; activeId: string | null; versions: CustomTripVersion[] };
export type TripVersionStore = { schemaVersion: 1; routes: TripVersionBucket[] };

export function isCompatibleTripVersion(version: CustomTripVersion, structure: string): boolean {
  return version.structure === structure && tripStructure(version.stops) === structure;
}

export function isTripVersionStore(value: unknown): value is TripVersionStore {
  if (!value || typeof value !== "object") return false;
  const store = value as Record<string, unknown>;
  if (store.schemaVersion !== 1 || !Array.isArray(store.routes) || store.routes.length > 200) return false;
  const routeKeys = new Set<string>();
  return store.routes.every((raw: unknown) => {
    if (!raw || typeof raw !== "object") return false;
    const route = raw as Record<string, unknown>;
    if (typeof route.routeKey !== "string" || route.routeKey.length > 2000 || routeKeys.has(route.routeKey)) return false;
    routeKeys.add(route.routeKey);
    if (route.activeId !== null && typeof route.activeId !== "string") return false;
    if (!Array.isArray(route.versions) || route.versions.length > MAX_CUSTOM_TRIPS) return false;
    const ids = new Set<string>();
    return route.versions.every((entry: unknown) => {
      if (!entry || typeof entry !== "object") return false;
      const v = entry as Record<string, unknown>;
      if (typeof v.id !== "string" || ids.has(v.id)) return false;
      ids.add(v.id);
      return typeof v.name === "string" && v.name.trim().length > 0 && v.name.length <= 60 &&
        typeof v.createdAt === "string" && Number.isFinite(Date.parse(v.createdAt)) &&
        typeof v.updatedAt === "string" && Number.isFinite(Date.parse(v.updatedAt)) &&
        typeof v.structure === "string" && /^[a-f0-9]{8}$/.test(v.structure) && isRefinementStops(v.stops);
    }) && (route.activeId === null || ids.has(route.activeId));
  });
}
