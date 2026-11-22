import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useTripRefinement } from "@/components/views/plan/review/useTripRefinement";
import type { ReviewRoute } from "@/components/views/plan/review/useReviewRoute";
import type { ReviewSegment } from "@/components/views/plan/review/TripReviewCanvas";
import { useTripVersions } from "@/hooks/useTripVersions";
import { buildPdfModel } from "@/utils/pdfModel";
import { buildRefinementContext, tripStructure } from "@/core/utils/tripRefinement";
import { LS_KEYS } from "@/core/lsKeys";
import { readRefinementDraft, saveRefinementDraft } from "@/components/views/plan/review/refinementDraft";
import type { Country } from "@/core/types";

const country: Country = { name: "Norway", lat: 60, lng: 10, bestMonths: [], budget: "₹20K", experiences: [] };
const plan = { duration: "1 day", days: [{ label: "Day 1 — Oslo", activities: ["System museum plan"] }], costPerPerson: "₹20K", note: "" };
const customStops = [{ name: "Norway", plan: { ...plan, days: [{ label: "Day 1 — Oslo", activities: ["Custom public transport route"] }] } }];
const segment = { name: "Norway", plan, country } as ReviewSegment;
const baseRoute = {
  ready: true, orderedNames: ["Norway"], orderedSegments: [segment], segments: [segment],
  orderedCountries: [country], orderedComposed: plan, signature: "Norway",
  routeStops: [{ name: "Norway", dayCount: 1 }], canCinematic: true, canAutoArrange: true,
} as ReviewRoute;
const routeKey = JSON.stringify(["international", "India", "couple", ["Norway"]]);

describe("active custom route integration", () => {
  it("uses the chosen snapshot consistently for the route and PDF while preserving the original", () => {
    const original = JSON.stringify(baseRoute);
    const { result, rerender } = renderHook(({ enabled }) => ({
      refinement: useTripRefinement({ baseRoute, homeCountry: "India", basis: "couple", scope: "international", enabled }),
      store: useTripVersions(routeKey, true),
    }), { initialProps: { enabled: true } });
    act(() => { result.current.store.save("Car-free", customStops); });
    const route = result.current.refinement.activeRoute;
    expect(route.orderedSegments[0].plan.days[0].activities).toEqual(["Custom public transport route"]);
    expect(route.orderedComposed.days[0].activities).toEqual(["Custom public transport route"]);
    expect(buildPdfModel(route.orderedComposed, country, "India", route.routeStops).sections[0].days[0].activities).toEqual(["Custom public transport route"]);
    expect(route.canCinematic).toBe(false);
    expect(JSON.stringify(baseRoute)).toBe(original);
    rerender({ enabled: false });
    expect(result.current.refinement.activeRoute).toBe(baseRoute);
    expect(result.current.refinement.onRefineDay).toBeUndefined();
    expect(result.current.store.versions).toHaveLength(1);
  });

  it("keeps earlier snapshots without applying them to a changed day structure", () => {
    const { result } = renderHook(() => ({
      refinement: useTripRefinement({ baseRoute, homeCountry: "India", basis: "couple", scope: "international", enabled: true }),
      store: useTripVersions(routeKey, true),
    }));
    act(() => { result.current.store.save("Earlier", [{ name: "Norway", plan: { ...plan, days: [{ label: "Day 1 — Bergen", activities: ["Walk"] }] } }]); });
    expect(result.current.refinement.activeRoute).toBe(baseRoute);
    expect(result.current.store.versions).toHaveLength(1);
    const stored = JSON.parse(localStorage.getItem(LS_KEYS.TRIP_VERSIONS)!);
    stored.routes[0].versions[0].structure = tripStructure([{ name: "Norway", plan }]);
    localStorage.setItem(LS_KEYS.TRIP_VERSIONS, JSON.stringify(stored));
    act(() => { window.dispatchEvent(new Event("storage")); });
    expect(result.current.refinement.activeRoute).toBe(baseRoute);
    expect(result.current.store.versions).toHaveLength(1);
  });

  it("keeps a saved day request closed on mount and resumes only when Ask AI is clicked", () => {
    const context = buildRefinementContext(routeKey, [{ name: "Norway", plan }], "India", "couple", 1);
    saveRefinementDraft({ contextId: context.id, routeKey, day: 1, question: "Late start", response: "", name: "Later", update: false, savedAt: Date.now() });
    const { result } = renderHook(() => useTripRefinement({ baseRoute, homeCountry: "India", basis: "couple", scope: "international", enabled: true }));
    expect(result.current.dialog).toBeNull();
    expect(readRefinementDraft()?.question).toBe("Late start");
    act(() => result.current.onRefineDay?.(1));
    expect(result.current.dialog).not.toBeNull();
  });

  it.each(["close button", "Escape", "backdrop"])("keeps a dismissed handoff closed after refresh (%s), and discards only explicitly", (dismissal) => {
    function Harness() {
      const refinement = useTripRefinement({ baseRoute, homeCountry: "India", basis: "couple", scope: "international", enabled: true });
      return <><button onClick={refinement.onRefineTrip}>Ask AI</button>{refinement.versionBar}{refinement.dialog}</>;
    }
    const first = render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Ask AI" }));
    fireEvent.change(screen.getByLabelText("What would you like to change?"), { target: { value: "Noon start" } });
    fireEvent.click(screen.getByRole("button", { name: "I have Google's answer" }));
    fireEvent.change(screen.getByLabelText("Google's answer"), { target: { value: "Partial response" } });
    if (dismissal === "Escape") fireEvent.keyDown(document, { key: "Escape" });
    else if (dismissal === "close button") fireEvent.click(screen.getByRole("button", { name: "Close AI assistant" }));
    else fireEvent.click(screen.getByRole("dialog").parentElement!);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(readRefinementDraft()).toMatchObject({ question: "Noon start", response: "Partial response" });
    first.unmount();
    render(<Harness />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(readRefinementDraft()).toMatchObject({ question: "Noon start", response: "Partial response" });
    fireEvent.click(screen.getByRole("button", { name: "Ask AI" }));
    expect(screen.getByLabelText("Google's answer")).toHaveValue("Partial response");
    fireEvent.click(screen.getByRole("button", { name: "Discard draft" }));
    expect(readRefinementDraft()).toBeNull();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("clears the handoff only after acceptance persists successfully", () => {
    function Harness() {
      const refinement = useTripRefinement({ baseRoute, homeCountry: "India", basis: "couple", scope: "international", enabled: true });
      return <><button onClick={refinement.onRefineTrip}>Ask AI</button>{refinement.versionBar}{refinement.dialog}</>;
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Ask AI" }));
    const context = buildRefinementContext(routeKey, [{ name: "Norway", plan }], "India", "couple");
    const response = JSON.stringify({ schemaVersion: 1, contextId: context.id, summary: "A later start", changes: [{ day: 1, label: plan.days[0].label, activities: ["Take the tram"] }] });
    fireEvent.click(screen.getByRole("button", { name: "I have Google's answer" }));
    fireEvent.change(screen.getByLabelText("Google's answer"), { target: { value: response } });
    fireEvent.click(screen.getByRole("button", { name: "Preview changes" }));
    expect(readRefinementDraft()).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Accept changes" }));
    expect(readRefinementDraft()).toBeNull();
    expect(screen.getByRole("button", { name: "Trip version" })).toHaveTextContent("Custom trip 1");
    fireEvent.click(screen.getByRole("button", { name: "Trip version" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /^System Trip/ }));
    const dayContext = buildRefinementContext(routeKey, [{ name: "Norway", plan }], "India", "couple", 1);
    saveRefinementDraft({ contextId: dayContext.id, routeKey, day: 1, question: "Keep my day request", response: "Pending day answer", name: "Day draft", update: false, savedAt: Date.now() });
    fireEvent.click(screen.getByRole("button", { name: "Ask AI" }));
    fireEvent.click(screen.getByRole("button", { name: "I have Google's answer" }));
    fireEvent.change(screen.getByLabelText("Google's answer"), { target: { value: response } });
    fireEvent.click(screen.getByRole("button", { name: "Preview changes" }));
    expect(screen.getByLabelText("Version name")).toHaveValue("Custom trip 2");
    fireEvent.click(screen.getByRole("button", { name: "Accept changes" }));
    expect(screen.getByRole("button", { name: "Trip version" })).toHaveTextContent("Custom trip 2");
    expect(readRefinementDraft(dayContext.id)?.question).toBe("Keep my day request");
  });
});
