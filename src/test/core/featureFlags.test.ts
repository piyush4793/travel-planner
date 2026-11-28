import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { getFeatureFlags, isEnabled, isPaidTier, setFeatureFlag, resolveFeatureFlags } from "@/core/featureFlags.ts";
import { RELEASE_FEATURES } from "@/core/release/releaseConfig";

describe("featureFlags — P0", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("returns default flags when nothing is stored", () => {
    const flags = getFeatureFlags();
    expect(flags).toHaveProperty("searchableHomeCountry");
    expect(flags).toHaveProperty("tripRefinement");
    expect(flags).toHaveProperty("pdfExport");
    expect(flags).toHaveProperty("paidFeatures");
    expect(flags).toHaveProperty("multiCountryPlanning");
  });

  it("multiCountryPlanning is a free flag, on by default", () => {
    expect(isEnabled("multiCountryPlanning")).toBe(true);
    setFeatureFlag("multiCountryPlanning", false);
    expect(isEnabled("multiCountryPlanning")).toBe(false);
  });

  it("enables keyless refinement by default", () => {
    expect(isEnabled("tripRefinement")).toBe(true);
    expect(isEnabled("pdfExport")).toBe(true);
  });

  it("setFeatureFlag persists to localStorage", () => {
    setFeatureFlag("searchableHomeCountry", true);
    const raw = localStorage.getItem("tp_features");
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!);
    expect(parsed.searchableHomeCountry).toBe(true);
  });

  it("stored overrides merge with defaults", () => {
    localStorage.setItem("tp_features", JSON.stringify({ searchableHomeCountry: true }));
    const flags = getFeatureFlags();
    expect(flags.tripRefinement).toBe(true);
  });

  it("ignores retired and malformed overrides without losing valid gates", async () => {
    vi.resetModules();
    localStorage.setItem("tp_features", JSON.stringify({ llmPlanning: true, tripRefinement: false, pdfExport: "false" }));
    const flags = await import("@/core/featureFlags.ts");
    expect(flags.isEnabled("tripRefinement")).toBe(false);
    expect(flags.isEnabled("pdfExport")).toBe(true);
    expect(flags.getFeatureFlags()).not.toHaveProperty("llmPlanning");
    flags.setFeatureFlag("tripRefinement", true);
    expect(JSON.parse(localStorage.getItem("tp_features")!)).not.toHaveProperty("llmPlanning");
  });

  it.each([null, "not-an-object"] )("uses defaults for malformed stored flags: %s", async (stored) => {
    vi.resetModules();
    localStorage.setItem("tp_features", JSON.stringify(stored));
    const { isEnabled } = await import("@/core/featureFlags.ts");
    expect(isEnabled("tripRefinement")).toBe(true);
  });

  describe("paid tier gating", () => {
    it("paidFeatures defaults to true", () => {
      expect(isPaidTier()).toBe(true);
    });

    it("tripRefinement is available by default and respects its premium capability boundary", () => {
      expect(isEnabled("tripRefinement")).toBe(true);
      setFeatureFlag("paidFeatures", false);
      expect(isEnabled("tripRefinement")).toBe(false);
    });

    it("pdfExport is enabled when paidFeatures=true", () => {
      setFeatureFlag("paidFeatures", true);
      setFeatureFlag("pdfExport", true);
      expect(isEnabled("pdfExport")).toBe(true);
    });

    it("pdfExport is disabled when paidFeatures=false even if flag is true", () => {
      setFeatureFlag("paidFeatures", false);
      setFeatureFlag("pdfExport", true);
      expect(isEnabled("pdfExport")).toBe(false);
    });

    it("free features are unaffected by paidFeatures", () => {
      setFeatureFlag("paidFeatures", false);
      setFeatureFlag("searchableHomeCountry", true);
      expect(isEnabled("searchableHomeCountry")).toBe(true);
    });

    it("paidFeatures flag itself is not gated", () => {
      setFeatureFlag("paidFeatures", true);
      expect(isEnabled("paidFeatures")).toBe(true);
      setFeatureFlag("paidFeatures", false);
      expect(isEnabled("paidFeatures")).toBe(false);
    });
  });
});

describe("owner release bound", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("production resolution ignores stored, restored or URL-driven overrides", () => {
    expect(resolveFeatureFlags("web", false, { tripRefinement: false, paidFeatures: false })).toEqual(RELEASE_FEATURES.web);
    expect(resolveFeatureFlags("android", false, { pdfExport: false })).toEqual(RELEASE_FEATURES.android);
  });

  it("keeps Cinematic on for web and off for Android regardless of production overrides", () => {
    expect(resolveFeatureFlags("web", false, { cinematic: false }).cinematic).toBe(true);
    expect(resolveFeatureFlags("android", false, { cinematic: true }).cinematic).toBe(false);
  });

  it("dev resolution applies allow-listed overrides on top of the target's release table", () => {
    expect(resolveFeatureFlags("android", true, { pdfExport: false, llmPlanning: true })).toEqual({ ...RELEASE_FEATURES.android, pdfExport: false });
  });

  it("a production build neither reads nor writes local overrides", async () => {
    vi.stubEnv("DEV", false);
    vi.resetModules();
    localStorage.setItem("tp_features", JSON.stringify({ tripRefinement: false }));
    const flags = await import("@/core/featureFlags.ts");

    expect(flags.isEnabled("tripRefinement")).toBe(RELEASE_FEATURES.web.tripRefinement);
    flags.setFeatureFlag("pdfExport", false);
    expect(flags.isEnabled("pdfExport")).toBe(RELEASE_FEATURES.web.pdfExport);
    expect(JSON.parse(localStorage.getItem("tp_features")!)).toEqual({ tripRefinement: false });
  });
});
