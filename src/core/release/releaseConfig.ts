import type { FeatureFlags } from "../featureFlags";

/**
 * The store/channel a build is produced for, chosen at build time with
 * `vite build --mode android` (default: web). Tests and `npm run dev` use web.
 */
export type ReleaseTarget = "web" | "android";

export const RELEASE_TARGET: ReleaseTarget = __RELEASE_TARGET__;

/**
 * Owner-controlled feature decisions, compiled into each build.
 *
 * Production builds use exactly this table for their target: localStorage
 * values, restored backups and URLs cannot switch a feature on or off. Local
 * overrides (the Dev Flags panel) work only in Vite dev builds.
 *
 * These are build-time product switches, NOT payment or entitlement security:
 * anyone can modify a shipped web bundle or APK. A paid unlock would need
 * Google Play Billing with server-side purchase verification, and a live
 * remote kill switch would need a trusted backend — neither exists today.
 *
 * Release process: edit the target's row, run `npm run validate`, then build
 * (`npm run build` for web, `npm run android:bundle` for Android).
 */
export const RELEASE_FEATURES: Readonly<Record<ReleaseTarget, Readonly<FeatureFlags>>> = {
  web: {
    paidFeatures: true,
    tripRefinement: true,
    pdfExport: true,
    searchableHomeCountry: false,
    multiCountryPlanning: true,
    cinematic: true,
  },
  android: {
    paidFeatures: true,
    tripRefinement: true,
    pdfExport: true,
    searchableHomeCountry: false,
    multiCountryPlanning: true,
    cinematic: false,
  },
};

/** Public web address the Android app shares (the WebView's own origin is https://localhost). */
export const PUBLIC_WEB_URL = "https://piyush4793.github.io/travel-planner/";
