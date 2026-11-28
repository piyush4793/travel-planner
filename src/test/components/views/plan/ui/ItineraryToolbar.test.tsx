import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ItineraryToolbar from "@/components/views/plan/ui/ItineraryToolbar";
import { resolveFeatureFlags, setFeatureFlag } from "@/core/featureFlags.ts";
import type { Country } from "@/core/types.ts";
import type { TripPlan } from "@/core/utils/tripPlans.ts";

const country: Country = { name: "Japan", lat: 0, lng: 0, bestMonths: [], budget: "", experiences: [] };
const plan: TripPlan = {
  duration: "5 days",
  costPerPerson: "₹1L – ₹2L",
  days: [{ label: "Day 1 — Tokyo", activities: ["x"] }],
  note: "",
  costBasis: "couple",
};

afterEach(() => {
  setFeatureFlag("pdfExport", true);
  setFeatureFlag("cinematic", true);
});

describe("ItineraryToolbar", () => {
  it("gates Cinematic behind capability + handler (Share now lives in the header)", () => {
    const onCinematic = vi.fn();
    render(
      <ItineraryToolbar country={country} plan={plan} homeCountry="India" canCinematic onCinematic={onCinematic} />,
    );
    expect(screen.queryByRole("button", { name: "Share your trip plan" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Watch the animated cinematic journey" }));
    expect(onCinematic).toHaveBeenCalled();
  });

  it("hides Cinematic when not route-mappable even with a handler", () => {
    render(
      <ItineraryToolbar country={country} plan={plan} homeCountry="India" canCinematic={false} onCinematic={vi.fn()} />,
    );
    expect(screen.queryByRole("button", { name: "Watch the animated cinematic journey" })).not.toBeInTheDocument();
  });

  it.each(["web", "android"] as const)("applies the %s release gate without hiding PDF or Ask AI", (target) => {
    const flags = resolveFeatureFlags(target, false, { cinematic: target === "android" });
    setFeatureFlag("cinematic", flags.cinematic);
    const onCinematic = vi.fn();
    render(
      <ItineraryToolbar country={country} plan={plan} homeCountry="India" canCinematic onCinematic={onCinematic} onRefineTrip={vi.fn()} />,
    );

    const cinematic = screen.queryByRole("button", { name: "Watch the animated cinematic journey" });
    if (target === "web") {
      expect(cinematic).toBeInTheDocument();
      fireEvent.click(cinematic!);
      expect(onCinematic).toHaveBeenCalledOnce();
    } else {
      expect(cinematic).not.toBeInTheDocument();
      expect(onCinematic).not.toHaveBeenCalled();
    }
    expect(screen.getByRole("button", { name: "Export this itinerary as a PDF" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ask AI about the whole trip" })).toBeInTheDocument();
  });

  it("hides PDF when the pdfExport flag is off", () => {
    setFeatureFlag("pdfExport", false);
    render(<ItineraryToolbar country={country} plan={plan} homeCountry="India" />);
    expect(screen.queryByRole("button", { name: "Export this itinerary as a PDF" })).not.toBeInTheDocument();
  });

  it("renders nothing when no action is available", () => {
    setFeatureFlag("pdfExport", false);
    setFeatureFlag("cinematic", false);
    const { container } = render(<ItineraryToolbar country={country} plan={plan} homeCountry="India" canCinematic onCinematic={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("offers whole-trip Ask AI as a tool", () => {
    setFeatureFlag("pdfExport", false);
    const onRefineTrip = vi.fn();
    render(<ItineraryToolbar country={country} plan={plan} homeCountry="India" onRefineTrip={onRefineTrip} />);
    fireEvent.click(screen.getByRole("button", { name: "Ask AI about the whole trip" }));
    expect(onRefineTrip).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: /own AI provider/ })).not.toBeInTheDocument();
  });
});
