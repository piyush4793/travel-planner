import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
// MapLibre 6 resolves its worker next to its own module URL, which no longer
// exists once bundled; ship the worker as a hashed asset and point MapLibre at it.
import mapWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import type { Country } from "../../core/types";
import HoverCard from "../map/HoverCard";
import { buildMarkerElement, computeHoverPosition } from "../../utils/mapMarkers";

/** Hidden-map lifecycle shared with the cinematic: created on demand, then ready or failed. */
export type MapStatus = "idle" | "ready" | "failed";

type Props = {
  countries: Country[];
  onSelect?: (c: Country) => void;
  highlightedNames?: string[];
  /** Called with the map once its style has loaded (null when it unmounts). */
  onMapReady?: (map: maplibregl.Map | null) => void;
  /** The map could not start (e.g. no WebGL2) or its style failed to load (e.g. offline). */
  onMapError?: () => void;
};

// Carto Voyager — free, no API key, reliable CORS
// OpenFreeMap (tiles.openfreemap.org) was primary but has intermittent CORS/403 issues
const MAP_STYLE = "https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json";

type HoverState = { country: Country; x: number; y: number } | null;

// Stable empty default so omitting `highlightedNames` doesn't hand the marker
// effect a fresh array reference on every render (which would rebuild all markers).
const NO_HIGHLIGHTS: string[] = [];

export default function MapView({
  countries,
  onSelect,
  highlightedNames = NO_HIGHLIGHTS,
  onMapReady,
  onMapError,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const onSelectRef = useRef(onSelect);
  useEffect(() => { onSelectRef.current = onSelect; }, [onSelect]);

  const [hovered, setHovered] = useState<HoverState>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    let map: maplibregl.Map;
    try {
      maplibregl.setWorkerUrl(mapWorkerUrl);
      map = new maplibregl.Map({
        container: containerRef.current,
        style: MAP_STYLE,
        center: [20, 20],
        zoom: 1.8,
      });
    } catch {
      // MapLibre 6 needs WebGL2; without it the constructor throws.
      onMapError?.();
      return;
    }
    map.addControl(new maplibregl.NavigationControl(), "bottom-right");
    map.on("movestart", () => setHovered(null));

    // Report readiness only once the style has loaded, so the cinematic never
    // adds its layers to a map that is still fetching its style.
    let loaded = false;
    let failed = false;
    const fail = () => {
      if (loaded || failed) return;
      failed = true;
      clearTimeout(loadTimer);
      onMapError?.();
    };
    const loadTimer = setTimeout(fail, 15000);
    const ready = () => {
      if (failed) return;
      loaded = true;
      clearTimeout(loadTimer);
      onMapReady?.(map);
    };
    map.on("error", (event) => {
      if (event && ("sourceId" in event || "tile" in event)) return;
      fail();
    });
    mapRef.current = map;
    if (map.isStyleLoaded()) ready();
    else map.once("load", ready);
    return () => {
      clearTimeout(loadTimer);
      map.remove();
      mapRef.current = null;
      onMapReady?.(null);
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const controller = new AbortController();
    const { signal } = controller;

    const addMarkers = () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];

      countries.forEach((country) => {
        const isCombo = highlightedNames.includes(country.name);
        const el = buildMarkerElement(country.name, { isCombo });

        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([country.lng, country.lat])
          .addTo(map);

        el.addEventListener("click", () => onSelectRef.current?.(country), { signal });
        el.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelectRef.current?.(country);
          }
        }, { signal });

        const showHover = () => {
          if (!containerRef.current) return;
          const cRect = containerRef.current.getBoundingClientRect();
          const eRect = el.getBoundingClientRect();
          setHovered({ country, ...computeHoverPosition(cRect, eRect) });
        };
        const hideHover = () => setHovered(null);
        // Pointer + keyboard parity: focus/blur mirror mouseenter/mouseleave so
        // keyboard users tabbing between markers get the same preview card.
        el.addEventListener("mouseenter", showHover, { signal });
        el.addEventListener("mouseleave", hideHover, { signal });
        el.addEventListener("focus", showHover, { signal });
        el.addEventListener("blur", hideHover, { signal });

        markersRef.current.push(marker);
      });
    };

    if (map.isStyleLoaded()) addMarkers();
    else map.once("load", addMarkers);

    return () => {
      controller.abort();
      map.off("load", addMarkers);
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
    };
  }, [countries, highlightedNames]);

  return (
    <div ref={containerRef} className="w-full h-full relative">
      {hovered && (
        <HoverCard
          country={hovered.country}
          x={hovered.x}
          y={hovered.y}
        />
      )}
    </div>
  );
}
