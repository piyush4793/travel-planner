import { describe, expect, it } from "vitest";
import { clearRefinementDraft, readRefinementDraft, saveRefinementDraft, type RefinementDraft } from "@/components/views/plan/review/refinementDraft";
import { LS_KEYS } from "@/core/lsKeys";

function draft(contextId: string, baseVersionId?: string): RefinementDraft {
  return { contextId, baseVersionId, routeKey: "route", question: "Late start", response: "Pending answer", name: "Later", update: false, savedAt: Date.now() };
}

describe("context-bound refinement drafts", () => {
  it("keeps day, whole-trip and base-version drafts independent and clears only the requested one", () => {
    const first = draft("day-1");
    const whole = draft("whole-trip");
    const custom = draft("day-1", "custom-version");
    expect(saveRefinementDraft(first)).toBe(true);
    expect(saveRefinementDraft(whole)).toBe(true);
    expect(saveRefinementDraft(custom)).toBe(true);
    expect(readRefinementDraft("day-1")).toEqual(first);
    expect(readRefinementDraft("whole-trip")).toEqual(whole);
    expect(readRefinementDraft("day-1", "custom-version")).toEqual(custom);
    clearRefinementDraft("whole-trip");
    expect(readRefinementDraft("whole-trip")).toBeNull();
    expect(readRefinementDraft("day-1")).toEqual(first);
    clearRefinementDraft("day-1", "custom-version");
    expect(readRefinementDraft("day-1")).toEqual(first);
    clearRefinementDraft("day-1");
    expect(localStorage.getItem(LS_KEYS.REFINEMENT_DRAFT)).toBeNull();
  });

  it("preserves a legacy single draft when saving a different request", () => {
    const legacy = draft("legacy");
    localStorage.setItem(LS_KEYS.REFINEMENT_DRAFT, JSON.stringify(legacy));
    expect(readRefinementDraft("legacy")).toEqual(legacy);
    expect(saveRefinementDraft(draft("new"))).toBe(true);
    expect(readRefinementDraft("legacy")).toEqual(legacy);
    expect(readRefinementDraft("new")).not.toBeNull();
  });

  it("does not evict pending drafts at the bounded storage limit, but permits updating them", () => {
    for (let i = 0; i < 8; i++) expect(saveRefinementDraft(draft(`day-${i}`))).toBe(true);
    const before = localStorage.getItem(LS_KEYS.REFINEMENT_DRAFT);
    expect(saveRefinementDraft(draft("ninth"))).toBe(false);
    expect(localStorage.getItem(LS_KEYS.REFINEMENT_DRAFT)).toBe(before);
    expect(saveRefinementDraft({ ...draft("day-0"), question: "Updated question" })).toBe(true);
    expect(readRefinementDraft("day-0")?.question).toBe("Updated question");
    expect(readRefinementDraft("day-7")).not.toBeNull();
  });

  it("releases expired requests without discarding still-current drafts", () => {
    localStorage.setItem(LS_KEYS.REFINEMENT_DRAFT, JSON.stringify([
      { ...draft("expired"), savedAt: Date.now() - 86_400_000 },
      draft("current"),
    ]));
    expect(readRefinementDraft("expired")).toBeNull();
    expect(saveRefinementDraft(draft("new"))).toBe(true);
    expect(readRefinementDraft("current")).not.toBeNull();
  });
});
