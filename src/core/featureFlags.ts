import { loadLS, saveLS } from "./storage";
import { LS_KEYS } from "./lsKeys";

/**
 * Feature gates — opt-in flags stored in localStorage.
 * Toggle via browser console: localStorage.setItem('tp_features', JSON.stringify({...}))
 *
 * Two-tier gating:
 *   paidFeatures — master gate for premium features (false = all paid features hidden)
 *   Individual flags — fine-grained control within a tier
 *
 * A paid feature requires BOTH paidFeatures=true AND its own flag=true.
 */
export type FeatureFlags = {
  searchableHomeCountry: boolean;
  pdfExport: boolean;
  paidFeatures: boolean;
  multiCountryPlanning: boolean;
  tripRefinement: boolean;
};

// Which individual flags require paidFeatures to be true
export const PAID_FLAGS: ReadonlySet<keyof FeatureFlags> = new Set(["pdfExport", "tripRefinement"]);

const DEFAULTS: FeatureFlags = {
  searchableHomeCountry: false,
  pdfExport: true,
  paidFeatures: true,
  multiCountryPlanning: true,
  tripRefinement: true,
};

let _cache: FeatureFlags | null = null;

export function featureFlagOverrides(value: unknown): Partial<FeatureFlags> {
  const flags: Partial<FeatureFlags> = {};
  if (!value || typeof value !== "object") return flags;
  for (const key of Object.keys(DEFAULTS) as (keyof FeatureFlags)[]) {
    const stored = (value as Record<string, unknown>)[key];
    if (typeof stored === "boolean") flags[key] = stored;
  }
  return flags;
}

export function getFeatureFlags(): FeatureFlags {
  if (_cache) return _cache;
  const stored = loadLS<unknown>(LS_KEYS.FEATURES, {});
  _cache = { ...DEFAULTS, ...featureFlagOverrides(stored) };
  return _cache;
}

export function setFeatureFlag<K extends keyof FeatureFlags>(key: K, value: FeatureFlags[K]): void {
  const flags = getFeatureFlags();
  flags[key] = value;
  _cache = flags;
  saveLS(LS_KEYS.FEATURES, flags);
}

/** Check if a feature is enabled. Paid features also require paidFeatures=true. */
export function isEnabled(flag: keyof FeatureFlags): boolean {
  const flags = getFeatureFlags();
  if (PAID_FLAGS.has(flag) && !flags.paidFeatures) return false;
  return flags[flag];
}

/** Check if the paid tier is active */
export function isPaidTier(): boolean {
  return getFeatureFlags().paidFeatures;
}
