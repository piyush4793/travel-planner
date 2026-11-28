/**
 * Absolute URL of the deployed app (works on any host / subpath, e.g. the
 * GitHub Pages `/travel-planner/` base). Shared by app-share and open-app flows.
 */
import { isNativeApp } from "../platform/runtime";
import { PUBLIC_WEB_URL } from "../release/releaseConfig";

export function appUrl(): string {
  // The WebView origin (https://localhost) is not shareable; point people at the public site.
  if (isNativeApp()) return PUBLIC_WEB_URL;
  if (typeof window === "undefined") return "";
  return new URL(import.meta.env.BASE_URL, window.location.origin).href;
}
