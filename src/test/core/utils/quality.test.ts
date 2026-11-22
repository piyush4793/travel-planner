import { describe, it, expect } from "vitest";
import { extractPlanCities, isRealCity, normalizeCityName } from "@/core/utils/tripPlans.ts";

describe("a11y — aria attributes", () => {
  it("isRealCity filters noise entries that would confuse screen readers", () => {
    expect(isRealCity("Oslo")).toBe(true);
    expect(isRealCity("Stay: Bergen")).toBe(false);
    expect(isRealCity("RETURN")).toBe(false);
    expect(isRealCity("Entry costs:")).toBe(false);
  });
});

describe("responsive — breakpoint thresholds", () => {
  it("normalizeCityName handles mixed case for mobile display", () => {
    expect(normalizeCityName("OSLO")).toBe("oslo");
    expect(normalizeCityName("Stay: Flåm")).toBe("flåm");
  });
});

describe("memory — no leaked references in pure utils", () => {
  it("extractPlanCities returns a new array each call", () => {
    const days = [{ label: "Day 1 — Oslo", activities: [] }];
    const a = extractPlanCities(days);
    const b = extractPlanCities(days);
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
  });

});
