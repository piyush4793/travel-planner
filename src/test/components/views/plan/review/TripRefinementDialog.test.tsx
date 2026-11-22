import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TripRefinementDialog from "@/components/views/plan/review/TripRefinementDialog";
import { buildRefinementContext, buildRefinementPrompt } from "@/core/utils/tripRefinement";
import type { TripPlan } from "@/core/utils/tripPlans";
import { saveRefinementDraft } from "@/components/views/plan/review/refinementDraft";
import { LS_KEYS } from "@/core/lsKeys";

const plan: TripPlan = { duration: "1 day", days: [{ label: "Day 1 — Oslo", activities: ["Old museum plan"] }], note: "Private scratchpad", costPerPerson: "₹20K", costBasis: "couple" };
const context = buildRefinementContext("route", [{ name: "Norway", plan }], "India", "couple", 1);
const answer = JSON.stringify({ schemaVersion: 1, contextId: context.id, summary: "A relaxed tram route", changes: [{ day: 1, label: "Day 1 — Oslo", activities: ["Tram to the park", "Walk along the harbour"] }] });

function mount(overrides: Partial<React.ComponentProps<typeof TripRefinementDialog>> = {}) {
  const onAccept = vi.fn(() => ({ ok: true as const }));
  const onClose = vi.fn();
  render(<TripRefinementDialog context={context} onAccept={onAccept} onClose={onClose} canCreate currentVersionName="System Trip" {...overrides} />);
  return { onAccept, onClose };
}

describe("keyless Google handoff dialog", () => {
  it("opens the prepared question in Google without needing clipboard access", () => {
    mount();
    expect(screen.queryByLabelText("Google's answer")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Gemini/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Open your prepared question and itinerary in Google/)).toBeInTheDocument();
    expect(screen.getByText(/Google may require.*sign.in/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/API key/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Public transport/i }));
    const google = screen.getByRole("link", { name: "Open Google AI Mode" });
    const prompt = buildRefinementPrompt(context, "We have no vehicle. Plan an efficient public transport and walking route, with realistic transfers and official timetable links.");
    expect(new URL(google.getAttribute("href")!).searchParams.get("q")).toBe(prompt);
    expect(screen.getByText("Prompt & privacy details").closest("details")).not.toHaveAttribute("open");
    fireEvent.click(google);
    expect(screen.getByLabelText("Google's answer")).toBeInTheDocument();
    expect(screen.getByText("Prompt & privacy details").closest("details")).not.toHaveAttribute("open");
    expect(google).toHaveAttribute("rel", "noopener noreferrer");
    expect(google.getAttribute("href")).not.toContain("Private");
    expect(screen.getByRole("link", { name: "Open Google again" })).toHaveAttribute("href", google.getAttribute("href"));
  });

  it("updates the prefilled URL when the question changes and does not write to the clipboard", () => {
    const writeText = vi.fn().mockRejectedValue(new Error("Clipboard denied"));
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    try {
      mount();
      const question = screen.getByLabelText("What would you like to change?");
      fireEvent.change(question, { target: { value: "A late start & vegetarian lunch + 公交" } });
      const google = screen.getByRole("link", { name: "Open Google AI Mode" });
      expect(new URL(google.getAttribute("href")!).searchParams.get("q")).toBe(buildRefinementPrompt(context, "A late start & vegetarian lunch + 公交"));
      fireEvent.click(google);
      expect(writeText).not.toHaveBeenCalled();
      expect(screen.getByLabelText("Google's answer")).toBeInTheDocument();
    } finally { vi.unstubAllGlobals(); }
  });

  it("keeps oversized requests complete and discloses the manual-copy fallback", () => {
    const large = buildRefinementContext("long", [{ name: "Norway", plan: { ...plan, days: Array.from({ length: 20 }, (_, i) => ({ label: `Day ${i + 1} — Oslo`, activities: ["Museum ".repeat(100)] })) } }], "India", "couple");
    mount({ context: large });
    expect(screen.queryByRole("link", { name: "Open Google AI Mode" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/too long.*nothing is shortened/i);
    const google = screen.getByRole("link", { name: "Copy & open Google" });
    expect(google).toHaveAttribute("href", "https://www.google.com/aimode");
    expect(google).toHaveAccessibleDescription(/Long request/);
    fireEvent.click(google);
    expect(screen.getByLabelText("Prompt to copy")).toHaveValue(buildRefinementPrompt(large, ""));
    expect(screen.getByText("Prompt & privacy details").closest("details")).toHaveAttribute("open");
    expect(screen.getByLabelText("Google's answer")).toBeInTheDocument();
  });

  it("requires a validated preview and explicit acceptance before saving", async () => {
    const { onAccept } = mount();
    expect(screen.queryByRole("button", { name: /Accept changes/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "I have Google's answer" }));
    fireEvent.change(screen.getByLabelText("Google's answer"), { target: { value: "invalid" } });
    fireEvent.click(screen.getByRole("button", { name: /Preview changes/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/JSON/i);
    expect(onAccept).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Google's answer"), { target: { value: answer } });
    fireEvent.click(screen.getByRole("button", { name: /Preview changes/i }));
    expect(screen.getByText("Old museum plan")).not.toBeVisible();
    expect(screen.getByText("Tram to the park")).toBeInTheDocument();
    expect(screen.queryByLabelText("Google's answer")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Prompt to copy")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Your updated itinerary" })).toHaveFocus();
    fireEvent.click(screen.getByText("Compare with current plan"));
    expect(screen.getByText("Old museum plan")).toBeVisible();
    fireEvent.change(screen.getByLabelText(/Version name/i), { target: { value: "Car-free Oslo" } });
    fireEvent.click(screen.getByRole("button", { name: /Accept changes/i }));
    expect(onAccept).toHaveBeenCalledWith("Car-free Oslo", expect.any(Array), undefined);
  });

  it("invalidates preview if the pasted answer changes and retains errors from failed saves", async () => {
    const onAccept = vi.fn(() => ({ ok: false as const, error: "Storage is full" }));
    mount({ onAccept });
    fireEvent.click(screen.getByRole("button", { name: "I have Google's answer" }));
    fireEvent.change(screen.getByLabelText("Google's answer"), { target: { value: answer } });
    fireEvent.click(screen.getByRole("button", { name: /Preview changes/i }));
    fireEvent.click(screen.getByRole("button", { name: /Accept changes/i }));
    expect(screen.getByRole("alert")).toHaveTextContent("Storage is full");
    fireEvent.click(screen.getByRole("button", { name: "Edit answer" }));
    fireEvent.change(screen.getByLabelText("Google's answer"), { target: { value: answer + "changed" } });
    expect(screen.queryByRole("button", { name: /Accept changes/i })).not.toBeInTheDocument();
    await waitFor(() => expect(onAccept).toHaveBeenCalledTimes(1));
  });

  it("blocks a fifth version but permits explicit update of a custom base", () => {
    mount({ canCreate: false, currentVersionId: "custom-1", currentVersionName: "Car-free" });
    fireEvent.click(screen.getByRole("button", { name: "I have Google's answer" }));
    fireEvent.change(screen.getByLabelText("Google's answer"), { target: { value: answer } });
    fireEvent.click(screen.getByRole("button", { name: /Preview changes/i }));
    expect(screen.getByRole("button", { name: /Accept changes/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Accept changes/i })).toHaveAccessibleDescription(/All four custom slots/);
    fireEvent.change(screen.getByLabelText("Version name"), { target: { value: "A new route" } });
    fireEvent.click(screen.getByLabelText(/Update.*Car-free/i));
    expect(screen.getByRole("button", { name: /Accept changes/i })).toBeEnabled();
    expect(screen.getByLabelText("Version name")).toHaveValue("Car-free");
    fireEvent.click(screen.getByLabelText(/Update.*Car-free/i));
    expect(screen.getByLabelText("Version name")).toHaveValue("A new route");
  });

  it("lets a traveller go back and edit the question without losing the answer", () => {
    mount();
    fireEvent.change(screen.getByLabelText("What would you like to change?"), { target: { value: "Start at noon" } });
    fireEvent.click(screen.getByRole("button", { name: "I have Google's answer" }));
    fireEvent.change(screen.getByLabelText("Google's answer"), { target: { value: answer } });
    fireEvent.click(screen.getByRole("button", { name: "Edit question" }));
    expect(screen.getByLabelText("What would you like to change?")).toHaveValue("Start at noon");
    fireEvent.click(screen.getByRole("button", { name: "I have Google's answer" }));
    expect(screen.getByLabelText("Google's answer")).toHaveValue(answer);
  });

  it("does not restore a draft from another base version with identical itinerary content", () => {
    saveRefinementDraft({ contextId: context.id, routeKey: context.routeKey, day: 1, baseVersionId: "another-version", question: "An unrelated draft", response: answer, name: "Old draft", update: true, savedAt: Date.now() });
    const before = localStorage.getItem(LS_KEYS.REFINEMENT_DRAFT);
    mount({ currentVersionId: "current-version", currentVersionName: "Current" });
    expect(screen.getByLabelText("What would you like to change?")).toHaveValue("");
    expect(screen.queryByLabelText("Google's answer")).not.toBeInTheDocument();
    expect(localStorage.getItem(LS_KEYS.REFINEMENT_DRAFT)).toBe(before);
  });

  it("reports failed draft persistence without claiming it was saved or losing older requests", () => {
    saveRefinementDraft({ contextId: "another-request", routeKey: "another-route", question: "Keep me", response: "", name: "Older", update: false, savedAt: Date.now() });
    const before = localStorage.getItem(LS_KEYS.REFINEMENT_DRAFT);
    const write = vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new DOMException("Storage full", "QuotaExceededError"); });
    mount();
    fireEvent.change(screen.getByLabelText("What would you like to change?"), { target: { value: "A new request" } });
    expect(screen.getByRole("status")).toHaveTextContent(/could not be saved/);
    expect(screen.getByText("Draft not saved on this device")).toBeInTheDocument();
    expect(localStorage.getItem(LS_KEYS.REFINEMENT_DRAFT)).toBe(before);
    write.mockRestore();
  });

  it("shows a multi-day itinerary with optional comparison of original notes and theme", () => {
    const multiPlan: TripPlan = { ...plan, days: [
      { ...plan.days[0], theme: "Original focus", planNote: "Original timing note" },
      { label: "Day 2 — Bergen", activities: ["Old Bergen walk"] },
    ] };
    const multiContext = buildRefinementContext("route", [{ name: "Norway", plan: multiPlan }], "India", "couple");
    const multiAnswer = JSON.stringify({ schemaVersion: 1, contextId: multiContext.id, summary: "Make both days easier", changes: [
      { day: 1, label: multiPlan.days[0].label, activities: ["Tram to the park"], theme: "A relaxed start", planNote: "Start at noon" },
      { day: 2, label: multiPlan.days[1].label, activities: ["A short harbour walk"] },
    ] });
    mount({ context: multiContext });
    fireEvent.click(screen.getByRole("button", { name: "I have Google's answer" }));
    fireEvent.change(screen.getByLabelText("Google's answer"), { target: { value: multiAnswer } });
    fireEvent.click(screen.getByRole("button", { name: "Preview changes" }));
    expect(screen.getByText(/2 days updated/)).toBeVisible();
    expect(screen.getByRole("heading", { name: multiPlan.days[0].label })).toBeVisible();
    expect(screen.getByRole("heading", { name: multiPlan.days[1].label })).toBeVisible();
    expect(screen.getByText("Start at noon")).toBeVisible();
    expect(screen.getByText("Original timing note")).not.toBeVisible();
    fireEvent.click(screen.getAllByText("Compare with current plan")[0]);
    expect(screen.getByText("Original timing note")).toBeVisible();
    expect(screen.getByText("Original focus")).toBeVisible();
  });
});
