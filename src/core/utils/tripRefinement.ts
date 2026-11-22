import type { BudgetBasis } from "./budget";
import { shiftPlanDays, type DayEntry, type TripPlan } from "./tripPlans";

export const MAX_CUSTOM_TRIPS = 4;
const MAX_RESPONSE_LENGTH = 100_000;
const MAX_GOOGLE_URL_LENGTH = 8000;
export const CUSTOM_PLAN_WARNING = "Custom itinerary: original cost estimate, not recalculated. Verify opening hours, fares and public transport before travelling.";

export type RefinementStop = { name: string; plan: TripPlan };
export type RefinementContext = {
  id: string;
  routeKey: string;
  stops: RefinementStop[];
  homeCountry: string;
  basis: BudgetBasis;
  day?: number;
};
type DayChange = { day: number; label: string; activities: string[]; planNote?: string; theme?: string };
export type RefinementResult =
  | { ok: true; stops: RefinementStop[]; summary: string; changes: DayChange[] }
  | { ok: false; error: string };
export type VersionWriteResult = { ok: true } | { ok: false; error: string };

export function refinementFingerprint(value: unknown): string {
  const text = JSON.stringify(value);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function tripStructure(stops: RefinementStop[]): string {
  return refinementFingerprint([...stops].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0).map((s) => [s.name, s.plan.days.map((d) => d.label)]));
}

export function buildRefinementContext(
  routeKey: string,
  stops: RefinementStop[],
  homeCountry: string,
  basis: BudgetBasis,
  day?: number,
): RefinementContext {
  return { id: refinementFingerprint([routeKey, stops, homeCountry, basis, day]), routeKey, stops, homeCountry, basis, day };
}

export function refinementDays(context: RefinementContext) {
  let offset = 0;
  return context.stops.flatMap((stop) => {
    const days = shiftPlanDays(stop.plan.days, offset).map((day) => ({ stop: stop.name, day }));
    offset += stop.plan.days.length;
    return days;
  })
    .map((entry, index) => ({ ...entry, number: index + 1 }));
}

export function buildRefinementPrompt(context: RefinementContext, question: string): string {
  const days = refinementDays(context).filter((d) => context.day === undefined || d.number === context.day);
  const template = {
    schemaVersion: 1,
    contextId: context.id,
    summary: "Briefly explain the changes and any uncertainty.",
    changes: days.slice(0, 1).map((d) => ({ day: d.number, label: d.day.label, activities: d.day.activities })),
  };
  return [
    "Help refine my existing Roamwise itinerary. Do not book or purchase anything.",
    `Origin: ${context.homeCountry}. Party: ${context.basis}. Route: ${context.stops.map((s) => s.name).join(" -> ")}.`,
    `Request: ${question.trim() || "Make this itinerary practical, enjoyable and efficient."}`,
    "Use public transport/walking unless I request otherwise. Explain late-start trade-offs, prioritise highlights, allow travel time and breaks.",
    "Check current official sources where possible; distinguish estimates from verified schedules/fares and include useful source URLs in activity text. Do not invent live availability.",
    "Keep the exact destinations, overnight cities, day labels and global day numbers. Preserve necessary transfers/check-ins. Only replace activities for the requested days; do not move activities into another day.",
    "Return a short explanation, followed by ONE valid JSON object matching the single-day example below. Copy contextId and each label exactly. Add an entry for each changed day; return its complete ordered activity list, not just additions. Omit unchanged days. Optional planNote and theme must contain actual changes, never instructions or placeholders. All day references in activity text must use route-global numbers, including references to earlier countries. No HTML.",
    `Current days (route-global numbers; original labels are locked):\n${JSON.stringify(days.map((d) => ({ day: d.number, country: d.stop, label: d.day.label, activities: d.day.activities, planNote: d.day.planNote })), null, 2)}`,
    `Response template:\n${JSON.stringify(template, null, 2)}`,
  ].join("\n\n");
}

export function buildRefinementGoogleUrl(prompt: string): string | null {
  const url = new URL("https://www.google.com/search");
  url.search = new URLSearchParams({ udm: "50", q: prompt }).toString();
  // An app-side guard, not a Google guarantee; never truncate the request.
  return url.href.length <= MAX_GOOGLE_URL_LENGTH ? url.href : null;
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function text(value: unknown, max = 2000): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}
function strings(value: unknown, max = 40): value is string[] {
  return Array.isArray(value) && value.length <= max && value.every((v) => text(v));
}

export function isRefinementStops(value: unknown): value is RefinementStop[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 4) return false;
  return value.every((s) => {
    if (!object(s) || !text(s.name, 200) || !object(s.plan)) return false;
    const p = s.plan;
    if (typeof p.duration !== "string" || typeof p.costPerPerson !== "string" || typeof p.note !== "string") return false;
    if (p.warning !== undefined && typeof p.warning !== "string") return false;
    if (p.costBasis !== undefined && !["solo", "couple", "family4"].includes(String(p.costBasis))) return false;
    return Array.isArray(p.days) && p.days.length > 0 && p.days.length <= 366 && p.days.every((d: unknown) => {
      if (!object(d) || !text(d.label, 300) || !strings(d.activities) || d.activities.length === 0) return false;
      if (d.activitiesUseGlobalDays !== undefined && typeof d.activitiesUseGlobalDays !== "boolean") return false;
      if (!["theme", "pace", "planNote"].every((key) => d[key] === undefined || typeof d[key] === "string")) return false;
      if (d.hotels !== undefined && !strings(d.hotels)) return false;
      if (d.details !== undefined && (!Array.isArray(d.details) || !d.details.every((detail: unknown) =>
        object(detail) && text(detail.name) &&
        ["duration", "cost", "tip"].every((key) => detail[key] === undefined || typeof detail[key] === "string") &&
        (detail.priority === undefined || ["must-see", "recommended", "optional"].includes(String(detail.priority)))))) return false;
      return d.stays === undefined || (Array.isArray(d.stays) && d.stays.every((stay: unknown) =>
        object(stay) && text(stay.name) && typeof stay.price === "string" &&
        (stay.tier === undefined || ["budget", "mid", "premium"].includes(String(stay.tier)))));
    });
  });
}

function firstJsonObject(raw: string): string {
  const start = raw.indexOf("{");
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i >= 0 && i < raw.length; i++) {
    const char = raw[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) return raw.slice(start, i + 1);
  }
  return "";
}

export function parseRefinementResponse(raw: string, context: RefinementContext): RefinementResult {
  const fail = (error: string): RefinementResult => ({ ok: false, error });
  if (raw.length > MAX_RESPONSE_LENGTH) return fail("Response is too large (100,000 character limit). Paste only the JSON answer.");
  let parsed: unknown;
  try { parsed = JSON.parse(firstJsonObject(raw.replace(/^\uFEFF/, ""))); }
  catch { return fail("No valid JSON found. Ask Google to return the response template, then copy the complete JSON object."); }
  if (!object(parsed) || parsed.schemaVersion !== 1) return fail("Expected response schemaVersion 1.");
  if (typeof parsed.contextId !== "string" || parsed.contextId.trim().toLowerCase() !== context.id) return fail("This answer belongs to a different trip, day or request. Copy a fresh prompt from this window.");
  if (!text(parsed.summary, 3000)) return fail("The response needs a short summary (up to 3,000 characters).");
  const days = refinementDays(context);
  if (!Array.isArray(parsed.changes) || parsed.changes.length < 1 || parsed.changes.length > days.length) return fail("Include at least one changed day, within this trip.");
  const changes = new Map<number, DayChange>();
  const seen = new Set<number>();
  for (const change of parsed.changes) {
    if (!object(change) || !Number.isInteger(change.day) || Number(change.day) < 1 || Number(change.day) > days.length) return fail("A changed day number is outside this trip.");
    const number = Number(change.day);
    if (seen.has(number)) return fail(`Day ${number} appears more than once (duplicate day).`);
    seen.add(number);
    if (context.day !== undefined && number !== context.day) return fail(`This request can only change day ${context.day}.`);
    if (change.label !== days[number - 1].day.label) return fail(`Day ${number} label does not match. Keep "${days[number - 1].day.label}" exactly.`);
    if (!strings(change.activities, 30) || change.activities.length < 1) return fail(`Day ${number} needs 1–30 text activities, each up to 2,000 characters.`);
    if (change.planNote !== undefined && !text(change.planNote)) return fail(`Day ${number} planNote must be non-empty text, up to 2,000 characters.`);
    if (change.theme !== undefined && !text(change.theme, 200)) return fail(`Day ${number} theme must be non-empty text, up to 200 characters.`);
    const original = days[number - 1].day;
    const activities = change.activities.map((a) => a.trim());
    const note = (change.planNote as string | undefined)?.trim();
    const planNote = note === original.planNote?.trim() || note === "Logistics, public transport and timing; verify live services." ? undefined : note;
    const themeText = (change.theme as string | undefined)?.trim();
    const theme = themeText === original.theme?.trim() ? undefined : themeText;
    if (sameActivities(activities, original.activities) && !planNote && !theme) continue;
    changes.set(number, { day: number, label: String(change.label), activities, planNote, theme });
  }
  if (!changes.size) return fail("No changes found. Ask Google for at least one updated activity or logistics note.");
  let cursor = 0;
  const stops = context.stops.map((stop) => {
    let modified = false;
    const nextDays = stop.plan.days.map((day): DayEntry => {
      const change = changes.get(++cursor);
      if (!change) return day;
      modified = true;
      const activitiesChanged = !sameActivities(change.activities, days[cursor - 1].day.activities);
      return {
        ...day,
        ...(activitiesChanged ? { activities: change.activities, activitiesUseGlobalDays: true, details: undefined, pace: undefined } : {}),
        planNote: change.planNote ?? day.planNote, theme: change.theme ?? day.theme,
      };
    });
    const warning = stop.plan.warning?.includes(CUSTOM_PLAN_WARNING) ? stop.plan.warning : [stop.plan.warning, CUSTOM_PLAN_WARNING].filter(Boolean).join(" ");
    return modified ? { ...stop, plan: { ...stop.plan, days: nextDays, warning } } : stop;
  });
  return { ok: true, stops, summary: parsed.summary.trim(), changes: [...changes.values()] };
}

function sameActivities(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((activity, index) => activity.trim() === b[index].trim());
}
