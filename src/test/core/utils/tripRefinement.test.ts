import { describe, expect, it, vi } from "vitest";
import {
  buildRefinementContext,
  buildRefinementGoogleUrl,
  buildRefinementPrompt,
  parseRefinementResponse,
  refinementDays,
  tripStructure,
} from "@/core/utils/tripRefinement";
import { composeTripPlan, type TripPlan } from "@/core/utils/tripPlans";
import { buildShareText } from "@/components/country/panel/shareText";
import { buildPdfModel } from "@/utils/pdfModel";

const plan: TripPlan = {
  duration: "2 days", costPerPerson: "₹20K", note: "Original notes", costBasis: "couple",
  days: [
    { label: "Day 1 — Oslo", activities: ["Museum"], details: [{ name: "Museum", cost: "₹500" }], pace: "packed" },
    { label: "Day 2 — Oslo", activities: ["Park"] },
  ],
};

function context(day?: number) {
  return buildRefinementContext("route-1", [{ name: "Norway", plan }], "India", "couple", day);
}

function answer(ctx = context(), changes: unknown[] = [{ day: 1, activities: ["Take the tram to the museum"], planNote: "Start at noon" }]) {
  return JSON.stringify({ schemaVersion: 1, contextId: ctx.id, summary: "A later start by public transport", changes: changes.map((c) => ({ label: refinementDays(ctx)[Number((c as { day: number }).day) - 1]?.day.label, ...(c as object) })) });
}

describe("keyless trip refinement protocol", () => {
  it("encodes the complete prompt as one Google AI Mode query without leaking private notes", () => {
    const prompt = buildRefinementPrompt(context(2), "Start at noon & use 公交 + walking? #relaxed 🚌");
    const url = new URL(buildRefinementGoogleUrl(prompt)!);
    expect(url.origin + url.pathname).toBe("https://www.google.com/search");
    expect([...url.searchParams.keys()]).toEqual(["udm", "q"]);
    expect(url.searchParams.get("udm")).toBe("50");
    expect(url.searchParams.get("q")).toBe(prompt);
    expect(url.hash).toBe("");
    expect(url.searchParams.get("q")).toContain('"day": 2');
    expect(url.href).not.toContain("Original");
  });

  it("checks the encoded URL length and never sends a truncated prompt", () => {
    const prefix = buildRefinementGoogleUrl("")!;
    expect(buildRefinementGoogleUrl("x".repeat(8000 - prefix.length))).toHaveLength(8000);
    expect(buildRefinementGoogleUrl("x".repeat(8001 - prefix.length))).toBeNull();
    expect(buildRefinementGoogleUrl("公".repeat(1000))).toBeNull();
    expect(() => buildRefinementGoogleUrl("A partial surrogate: \uD800")).not.toThrow();
  });

  it("binds the answer to the exact base and removes stale detail metadata without mutating System Trip", () => {
    const ctx = context();
    const parsed = parseRefinementResponse(answer(ctx), ctx);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.stops[0].plan.days[0]).toMatchObject({ label: "Day 1 — Oslo", activities: ["Take the tram to the museum"], planNote: "Start at noon" });
    expect(parsed.stops[0].plan.days[0].details).toBeUndefined();
    expect(parsed.stops[0].plan.days[0].pace).toBeUndefined();
    expect(parsed.stops[0].plan.days[1]).toEqual(plan.days[1]);
    expect(plan.days[0].details).toHaveLength(1);
    expect(parsed.stops[0].plan.warning).toMatch(/original.*estimate/i);
  });

  it("accepts a fenced response with surrounding explanation", () => {
    expect(parseRefinementResponse(`Here is your plan:\n\`\`\`json\n${answer()}\n\`\`\``, context()).ok).toBe(true);
  });

  it.each([
    ["not JSON", /JSON/i],
    [JSON.stringify({ schemaVersion: 1, contextId: "another-trip", summary: "Wrong trip", changes: [{ day: 1, activities: ["Walk"] }] }), /context|trip|request/i],
    [answer(context(), [{ day: 0, activities: ["Walk"] }]), /day/i],
    [answer(context(), [{ day: 3, activities: ["Walk"] }]), /day/i],
    [answer(context(), [{ day: 1, activities: [] }]), /activit/i],
    [answer(context(), [{ day: 1, activities: [42] }]), /activit/i],
    [answer(context(), [{ day: 1, activities: ["Walk"] }, { day: 1, activities: ["Bus"] }]), /duplicate|once/i],
    ["x".repeat(100_001), /large|limit/i],
  ])("rejects malformed, oversized or mismatched content", (raw, error) => {
    const parsed = parseRefinementResponse(raw, context());
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toMatch(error);
  });

  it("limits a day request to that day and invalidates a response after the base changes", () => {
    const ctx = context(2);
    expect(parseRefinementResponse(answer(ctx, [{ day: 1, activities: ["Wrong day"] }]), ctx).ok).toBe(false);
    const changed = buildRefinementContext("route-1", [{ name: "Norway", plan: { ...plan, days: [{ ...plan.days[0], activities: ["Different"] }, plan.days[1]] } }], "India", "couple");
    expect(parseRefinementResponse(answer(), changed).ok).toBe(false);
  });

  it("numbers multi-stop days globally and only changes the correct stop", () => {
    const ctx = buildRefinementContext("multi", [{ name: "Norway", plan }, { name: "Denmark", plan }], "India", "couple", 3);
    const parsed = parseRefinementResponse(answer(ctx, [{ day: 3, activities: ["Metro then walk"] }]), ctx);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.stops[0].plan).toEqual(plan);
    expect(parsed.stops[1].plan.days[0].activities).toEqual(["Metro then walk"]);
  });

  it("exports explicit privacy, transport and structured-response instructions without private notes", () => {
    const prompt = buildRefinementPrompt(context(1), "No vehicle; start at noon");
    expect(prompt).toContain(context(1).id);
    expect(prompt).toContain("No vehicle; start at noon");
    expect(prompt).toContain('"schemaVersion": 1');
    expect(prompt).toContain("public transport");
    expect(prompt).not.toContain("Original notes");
  });

  it("uses the displayed labels and never shifts accepted route-global references twice", () => {
    const first = { ...plan, days: Array.from({ length: 7 }, (_, i) => ({ label: `Day ${i + 1} — Oslo`, activities: ["Walk"] })) };
    const ctx = buildRefinementContext("multi", [{ name: "Norway", plan: first }, { name: "Denmark", plan }], "India", "couple", 8);
    const activity = "Day 9: use the metro; keep the booking made on Day 1.";
    expect(buildRefinementPrompt(ctx, "Late start")).toContain('"label": "Day 8 — Oslo"');
    const parsed = parseRefinementResponse(answer(ctx, [{ day: 8, activities: [activity] }]), ctx);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.stops[1].plan.days[0].label).toBe("Day 1 — Oslo");
    const composed = composeTripPlan(parsed.stops, "couple");
    expect(composed.days[7]).toMatchObject({ label: "Day 8 — Oslo", activities: [activity] });
    const country = { name: "Nordic route", lat: 60, lng: 10, bestMonths: [], budget: "", experiences: [] };
    expect(buildShareText(country, "India", composed, true)).toContain(activity);
    expect(buildPdfModel(composed, country, "India").sections[0].days[7].activities).toEqual([activity]);
    const next = buildRefinementContext("multi", parsed.stops, "India", "couple", 8);
    expect(buildRefinementPrompt(next, "More changes")).toContain(activity);
  });

  it("preserves rich metadata on echoed days and logistics-only changes, and rejects no-op templates", () => {
    const ctx = context();
    const unchanged = { day: 1, activities: [" Museum "], planNote: "Logistics, public transport and timing; verify live services." };
    const parsed = parseRefinementResponse(answer(ctx, [unchanged, { day: 2, activities: ["A different park"] }]), ctx);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.changes).toHaveLength(1);
    expect(parsed.stops[0].plan.days[0]).toBe(plan.days[0]);
    const logistics = parseRefinementResponse(answer(ctx, [{ day: 1, activities: ["Museum"], planNote: "The tram departs at noon; verify the timetable." }]), ctx);
    expect(logistics.ok && logistics.stops[0].plan.days[0].details).toEqual(plan.days[0].details);
    const noop = parseRefinementResponse(answer(ctx, [unchanged]), ctx);
    expect(noop.ok).toBe(false);
    if (!noop.ok) expect(noop.error).toMatch(/no changes/i);
  });

  it("keeps existing warnings without duplicating the custom estimate notice", () => {
    const ctx = buildRefinementContext("route", [{ name: "Norway", plan: { ...plan, warning: "Length auto-expanded." } }], "India", "couple");
    const parsed = parseRefinementResponse(answer(ctx), ctx);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.stops[0].plan.warning).toContain("Length auto-expanded.");
    const next = buildRefinementContext("route", parsed.stops, "India", "couple");
    const twice = parseRefinementResponse(answer(next, [{ day: 1, activities: ["Another tram route"] }]), next);
    expect(twice.ok && twice.stops[0].plan.warning?.match(/Custom itinerary/g)).toHaveLength(1);
    expect(composeTripPlan([...parsed.stops, ...parsed.stops], "couple").warning?.match(/Custom itinerary/g)).toHaveLength(1);
  });

  it("keeps structural identity independent of browser collation and route display order", () => {
    const stops = [{ name: "Zambia", plan }, { name: "Thailand", plan }];
    const expected = tripStructure(stops);
    const compare = vi.spyOn(String.prototype, "localeCompare").mockImplementation(() => { throw new Error("Locale-dependent ordering"); });
    expect(tripStructure([...stops].reverse())).toBe(expected);
    compare.mockRestore();
  });
});
