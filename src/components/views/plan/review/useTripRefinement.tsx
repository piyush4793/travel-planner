import { useCallback, useMemo, useState } from "react";
import type { BudgetBasis } from "@/core/utils/budget";
import type { TripScope } from "@/core/trip/destinationSource";
import { composeTripPlan } from "@/core/utils/tripPlans";
import { tripSignature } from "@/core/utils/savedTrips";
import { buildRefinementContext, MAX_CUSTOM_TRIPS, tripStructure, type RefinementContext, type RefinementStop, type VersionWriteResult } from "@/core/utils/tripRefinement";
import { useTripVersions } from "@/hooks/useTripVersions";
import { isCompatibleTripVersion } from "@/core/utils/tripVersions";
import type { ReviewRoute } from "./useReviewRoute";
import TripRefinementDialog from "./TripRefinementDialog";
import TripVersionsBar from "./TripVersionsBar";
import { clearRefinementDraft } from "./refinementDraft";

type Request = { context: RefinementContext; baseId?: string; baseUpdatedAt?: string; baseName: string };
type Params = { baseRoute: ReviewRoute; homeCountry: string; basis: BudgetBasis; scope: TripScope; enabled: boolean };

export function useTripRefinement({ baseRoute, homeCountry, basis, scope, enabled }: Params) {
  const routeKey = JSON.stringify([scope, homeCountry, basis, [...baseRoute.orderedNames].sort()]);
  const versions = useTripVersions(routeKey, enabled);
  const baseStops = useMemo(() => baseRoute.orderedSegments.map((s) => ({ name: s.name, plan: s.plan })), [baseRoute.orderedSegments]);
  const structure = tripStructure(baseStops);
  const active = versions.active && isCompatibleTripVersion(versions.active, structure) ? versions.active : null;
  const [request, setRequest] = useState<Request | null>(null);

  const activeRoute = useMemo<ReviewRoute>(() => {
    if (!active) return baseRoute;
    const orderedSegments = active.stops.map((stop) => ({
      ...baseRoute.orderedSegments.find((s) => s.name === stop.name)!,
      plan: stop.plan,
    }));
    const orderedNames = active.stops.map((s) => s.name);
    return {
      ...baseRoute, orderedSegments, orderedNames, signature: tripSignature(orderedNames),
      orderedCountries: orderedNames.map((name) => baseRoute.orderedCountries.find((c) => c.name === name)!),
      orderedComposed: composeTripPlan(orderedSegments.map((s) => ({ name: s.name, plan: s.plan })), basis),
      routeStops: active.stops.map((stop) => ({ ...baseRoute.routeStops.find((s) => s.name === stop.name)!, dayCount: stop.plan.days.length, note: stop.plan.note })),
      canCinematic: false, canAutoArrange: false,
    };
  }, [active, baseRoute, basis]);
  const currentStops = useMemo(() => activeRoute.orderedSegments.map((s) => ({ name: s.name, plan: s.plan })), [activeRoute.orderedSegments]);
  const open = useCallback((day?: number) => {
    if (!enabled) return;
    setRequest({ context: buildRefinementContext(routeKey, currentStops, homeCountry, basis, day), baseId: active?.id, baseUpdatedAt: active?.updatedAt, baseName: active?.name ?? "System Trip" });
  }, [enabled, routeKey, currentStops, homeCountry, basis, active]);

  const close = useCallback(() => { setRequest(null); }, []);
  const discard = useCallback(() => {
    if (request) clearRefinementDraft(request.context.id, request.baseId);
    close();
  }, [request, close]);
  const takenNames = new Set(versions.versions.map((v) => v.name.toLowerCase()));
  const nameStem = active ? `${active.name.slice(0, 48)} revised` : "Custom trip";
  let suggestedName = active ? nameStem : `${nameStem} 1`;
  for (let n = 2; takenNames.has(suggestedName.toLowerCase()); n++) suggestedName = `${nameStem} ${n}`;
  function accept(name: string, stops: RefinementStop[], replaceId?: string): VersionWriteResult {
    if (!request) return { ok: false, error: "Start a new refinement request." };
    const latest = buildRefinementContext(routeKey, currentStops, homeCountry, basis, request.context.day);
    if (latest.id !== request.context.id || active?.id !== request.baseId) return { ok: false, error: "The base itinerary changed while you were away. Copy a fresh prompt before accepting." };
    const result = versions.save(name, stops, replaceId, replaceId ? request.baseUpdatedAt : undefined);
    if (result.ok) clearRefinementDraft(request.context.id, request.baseId);
    return result;
  }

  return {
    activeRoute, active,
    onRefineDay: enabled ? (day: number) => open(day) : undefined,
    onRefineTrip: enabled ? () => open() : undefined,
    versionBar: enabled ? <TripVersionsBar versions={versions.versions} activeId={active?.id} structure={structure} onSelect={versions.select} onRemove={versions.remove} onRename={(v, name) => versions.rename(v.id, name, v.updatedAt)} /> : undefined,
    dialog: enabled && request ? <TripRefinementDialog key={request.context.id} context={request.context} currentVersionId={request.baseId} currentVersionName={request.baseName} suggestedName={suggestedName} canCreate={versions.versions.length < MAX_CUSTOM_TRIPS} onClose={close} onDiscard={discard} onAccept={accept} /> : null,
  };
}
