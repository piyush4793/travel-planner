import { LS_KEYS } from "@/core/lsKeys";
import { loadLS, removeLS, saveLS } from "@/core/storage";

export type RefinementDraft = {
  contextId: string;
  routeKey: string;
  day?: number;
  baseVersionId?: string;
  question: string;
  response: string;
  name: string;
  update: boolean;
  savedAt: number;
};

function readDrafts(): RefinementDraft[] {
  const stored = loadLS<unknown>(LS_KEYS.REFINEMENT_DRAFT, null);
  const candidates = Array.isArray(stored) ? stored : [stored];
  const now = Date.now();
  return candidates.filter((value): value is RefinementDraft => {
    if (!value || typeof value !== "object") return false;
    const d = value as Record<string, unknown>;
    return typeof d.contextId === "string" && typeof d.routeKey === "string" &&
      typeof d.question === "string" && d.question.length <= 2000 &&
      typeof d.response === "string" && d.response.length <= 100_000 &&
      typeof d.name === "string" && d.name.length <= 60 && typeof d.update === "boolean" &&
      typeof d.savedAt === "number" && now - d.savedAt >= 0 && now - d.savedAt < 86_400_000 &&
      (d.day === undefined || (Number.isInteger(d.day) && Number(d.day) > 0)) &&
      (d.baseVersionId === undefined || typeof d.baseVersionId === "string");
  });
}

export function readRefinementDraft(contextId?: string, baseVersionId?: string): RefinementDraft | null {
  return readDrafts().find((draft) => contextId === undefined || (draft.contextId === contextId && draft.baseVersionId === baseVersionId)) ?? null;
}

export function saveRefinementDraft(draft: RefinementDraft): boolean {
  const drafts = [draft, ...readDrafts().filter((d) => d.contextId !== draft.contextId || d.baseVersionId !== draft.baseVersionId)];
  if (drafts.length > 8) return false;
  return saveLS(LS_KEYS.REFINEMENT_DRAFT, drafts) &&
    JSON.stringify(loadLS<unknown>(LS_KEYS.REFINEMENT_DRAFT, null)) === JSON.stringify(drafts);
}

export function clearRefinementDraft(contextId: string, baseVersionId?: string) {
  const remaining = readDrafts().filter((d) => d.contextId !== contextId || d.baseVersionId !== baseVersionId);
  if (remaining.length) saveLS(LS_KEYS.REFINEMENT_DRAFT, remaining);
  else removeLS(LS_KEYS.REFINEMENT_DRAFT);
}
