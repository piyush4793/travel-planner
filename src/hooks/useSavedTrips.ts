import { useCallback, useRef, useState } from "react";
import { loadLS, saveLS } from "../core/storage";
import { LS_KEYS } from "../core/lsKeys";
import { sanitizeSavedTrips, type SavedTrip } from "../core/utils/savedTrips";

/** Load + validate the persisted trips, dropping any corrupt entries. */
function loadSavedTrips(): SavedTrip[] {
  return sanitizeSavedTrips(loadLS<unknown>(LS_KEYS.SAVED_TRIPS, []));
}

function newId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
    /* fall through to the timestamp id */
  }
  return `trip_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Store for trips the traveller saved from the Plan wizard. Each entry is a
 * self-contained snapshot ({@link SavedTrip}) persisted to {@link LS_KEYS.SAVED_TRIPS},
 * so a saved trip survives later My List / rule changes. Upsert is keyed by the
 * route signature (`name`) so re-saving the same ordered route updates it in
 * place (preserving its id, favourite and original save time) instead of
 * duplicating. The list stays newest-first.
 */
export function useSavedTrips() {
  const [savedTrips, setSavedTrips] = useState<SavedTrip[]>(loadSavedTrips);
  const current = useRef(savedTrips);
  const pending = useRef<SavedTrip[] | null>(null);
  const [saveError, setSaveError] = useState(false);

  const commit = useCallback((next: SavedTrip[]) => {
    if (!saveLS(LS_KEYS.SAVED_TRIPS, next)) {
      pending.current = next;
      setSaveError(true);
      return false;
    }
    current.current = next;
    pending.current = null;
    setSavedTrips(next);
    setSaveError(false);
    return true;
  }, []);
  const retrySave = useCallback(() => pending.current ? commit(pending.current) : true, [commit]);

  const upsert = useCallback((snapshot: Omit<SavedTrip, "id" | "favorite">) => {
    const prev = pending.current ?? current.current;
    const idx = prev.findIndex((t) => t.name === snapshot.name);
    if (idx === -1) return commit([{ ...snapshot, id: newId() }, ...prev]);
    const existing = prev[idx];
    const next = [...prev];
    next[idx] = { ...snapshot, id: existing.id, favorite: existing.favorite, savedAt: existing.savedAt };
    return commit(next);
  }, [commit]);

  const remove = useCallback((id: string) =>
    commit((pending.current ?? current.current).filter((t) => t.id !== id)), [commit]);

  const toggleFavorite = useCallback((id: string) =>
    commit((pending.current ?? current.current).map((t) => (t.id === id ? { ...t, favorite: !t.favorite } : t))), [commit]);

  // Favourite by route signature (name) — used by the Plan wizard, which knows
  // the composed route it just auto-saved but not its store id.
  const toggleFavoriteByName = useCallback((name: string) =>
    commit((pending.current ?? current.current).map((t) => (t.name === name ? { ...t, favorite: !t.favorite } : t))), [commit]);

  const reload = useCallback(() => {
    current.current = loadSavedTrips();
    setSavedTrips(current.current);
    setSaveError(false);
    pending.current = null;
  }, []);

  return { savedTrips, saveError, retrySave, upsert, remove, toggleFavorite, toggleFavoriteByName, reload } as const;
}
