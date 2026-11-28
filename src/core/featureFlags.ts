import { loadLS, saveLS } from "./storage";
import { LS_KEYS } from "./lsKeys";
import { RELEASE_FEATURES, RELEASE_TARGET, type ReleaseTarget } from "./release/releaseConfig";

/**
 * Feature gates. The owner decides each build's values in
 * `release/releaseConfig.ts`; production builds ignore local overrides.
 *
 * Two-tier gating:
 *   paidFeatures — group gate for the premium-labelled features (no payments exist)
 *   Individual flags — fine-grained control within a tier
 *
 * A premium feature requires BOTH paidFeatures=true AND its own flag=true.
 */
export type FeatureFlags = {
  searchableHomeCountry: boolean;
  pdfExport: boolean;
  paidFeatures: boolean;
  multiCountryPlanning: boolean;
  tripRefinement: boolean;
  cinematic: boolean;
};

// Which individual flags require paidFeatures to be true
export const PAID_FLAGS: ReadonlySet<keyof FeatureFlags> = new Set(["pdfExport", "tripRefinement"]);

/** Local developer overrides (Dev Flags panel / tp_features) only exist in Vite dev builds. */
const OVERRIDES_ALLOWED = import.meta.env.DEV;

let _cache: FeatureFlags | null = null;

/** Allow-list a stored/restored override object down to known boolean flags. */
export function featureFlagOverrides(value: unknown): Partial<FeatureFlags> {
  const flags: Partial<FeatureFlags> = {};
  if (!value || typeof value !== "object") return flags;
  for (const key of Object.keys(RELEASE_FEATURES.web) as (keyof FeatureFlags)[]) {
    const stored = (value as Record<string, unknown>)[key];
    if (typeof stored === "boolean") flags[key] = stored;
  }
  return flags;
}

/**
 * Pure flag resolution: the target's release table, plus allow-listed local
 * overrides only when the build permits them (Vite dev).
 */
export function resolveFeatureFlags(target: ReleaseTarget, overridesAllowed: boolean, stored: unknown): FeatureFlags {
  const release = { ...RELEASE_FEATURES[target] };
  return overridesAllowed ? { ...release, ...featureFlagOverrides(stored) } : release;
}

export function getFeatureFlags(): FeatureFlags {
  if (_cache) return _cache;
  const stored = OVERRIDES_ALLOWED ? loadLS<unknown>(LS_KEYS.FEATURES, {}) : {};
  _cache = resolveFeatureFlags(RELEASE_TARGET, OVERRIDES_ALLOWED, stored);
  return _cache;
}

/** Dev-only: persist one override. Production builds keep the owner's release values. */
export function setFeatureFlag<K extends keyof FeatureFlags>(key: K, value: FeatureFlags[K]): void {
  if (!OVERRIDES_ALLOWED) return;
  const overrides = { ...featureFlagOverrides(loadLS<unknown>(LS_KEYS.FEATURES, {})), [key]: value };
  saveLS(LS_KEYS.FEATURES, overrides);
  _cache = null;
}

/** Check if a feature is enabled. Premium features also require paidFeatures=true. */
export function isEnabled(flag: keyof FeatureFlags): boolean {
  const flags = getFeatureFlags();
  if (PAID_FLAGS.has(flag) && !flags.paidFeatures) return false;
  return flags[flag];
}

/** Check if the premium-labelled group is enabled for this build */
export function isPaidTier(): boolean {
  return getFeatureFlags().paidFeatures;
}
