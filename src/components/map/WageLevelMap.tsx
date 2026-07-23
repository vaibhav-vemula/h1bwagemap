"use client";

import { geoAlbersUsa, geoPath } from "d3-geo";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ComposableMap,
  Geographies,
  Geography,
  ZoomableGroup,
} from "react-simple-maps";
import { feature, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import type { WageLevelRow } from "@/lib/types";
import { getWageLevel, wageLevelRowToThresholds } from "@/lib/wage-level";

const COUNTIES_TOPOJSON_URL = "https://unpkg.com/us-atlas@3/counties-10m.json";
const STATES_TOPOJSON_URL = "https://unpkg.com/us-atlas@3/states-10m.json";

const MAP_WIDTH = 800;
const MAP_HEIGHT = 600;
const PROJECTION_SCALE = 1000;
const DEFAULT_CENTER: [number, number] = [-97, 38];
const STATE_FIT_MAX_ZOOM = 9;

const LEVEL_COLORS: Record<string, string> = {
  "4": "#2f7a54",
  "3": "#4f9c6c",
  "2": "#8fbf6f",
  "1": "#d9b25f",
  "below-level-1": "#c9633f",
  "no-data": "#2b313a",
};

const LEVEL_LABELS: Record<string, string> = {
  "4": "Level 4",
  "3": "Level 3",
  "2": "Level 2",
  "1": "Level 1",
  "below-level-1": "Below Level 1",
  "no-data": "No data",
};

const MIN_ZOOM = 1;
const MAX_ZOOM = 40;

// The map's county shapes (us-atlas, built on an older Census TIGER vintage)
// don't match the current geography our wage/LCA data is keyed by in a
// handful of known cases:
//  - Connecticut replaced its 8 counties with 9 "Planning Regions" in 2022
//    (new FIPS 09110-09190); the map still ships the old county shapes.
//    Old counties don't map 1:1 onto the new regions (a few straddle two),
//    so each old county here points at its primary/larger-overlap region —
//    an approximation, not exact, but far better than showing no data at
//    all for the entire state.
//  - Alaska's Valdez-Cordova Census Area was split into Chugach (02063) and
//    Copper River (02066) in 2019; the map still ships the old combined
//    shape. We show whichever of the two has data (checked in order).
const LEGACY_FIPS_ALIASES: Record<string, string[]> = {
  "09001": ["09190"], // Fairfield -> Western Connecticut Planning Region
  "09003": ["09110"], // Hartford -> Capitol Planning Region
  "09005": ["09160"], // Litchfield -> Northwest Hills Planning Region
  "09007": ["09130"], // Middlesex -> Lower Connecticut River Valley Planning Region
  "09009": ["09170"], // New Haven -> South Central Connecticut Planning Region
  "09011": ["09180"], // New London -> Southeastern Connecticut Planning Region
  "09013": ["09110"], // Tolland -> Capitol Planning Region
  "09015": ["09150"], // Windham -> Northeastern Connecticut Planning Region
  "02261": ["02063", "02066"], // Valdez-Cordova -> Chugach, Copper River
};

function resolveDataFips(mapFips: string, wageLevelsByFips: Map<string, WageLevelRow>): string {
  if (wageLevelsByFips.has(mapFips)) return mapFips;
  for (const candidate of LEGACY_FIPS_ALIASES[mapFips] ?? []) {
    if (wageLevelsByFips.has(candidate)) return candidate;
  }
  return mapFips;
}

interface WageLevelMapProps {
  salary: number;
  wageLevels: WageLevelRow[];
  onCountySelect?: (countyFips: string, countyName: string) => void;
  selectedCountyFips?: string | null;
  filterStateFips?: string | null;
  filterStateName?: string | null;
}

interface HoverInfo {
  name: string;
  state: string | null;
  levelKey: string;
  fips: string;
  x: number;
  y: number;
}

// Minimal shape we rely on from topojson-client's output — avoids pulling in
// the full (and awkward) topojson-specification type package for this.
interface GeoFeatureLike {
  type: string;
  id?: string | number;
  geometry: unknown;
  properties?: Record<string, unknown>;
}

// react-simple-maps' <Geography> renders `d={geography.svgPath}` — it does
// NOT compute the path itself. <Geographies> normally precomputes svgPath
// for every feature it fetches; since the state-border mesh is built by hand
// (not via <Geographies>), svgPath has to be computed the same way here,
// with the same base projection, or the path renders with no `d` at all.
interface RenderableGeoFeature extends GeoFeatureLike {
  svgPath: string;
}

function formatCurrency(n: number): string {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

// Base (unzoomed) projection — must match ComposableMap's config so computed
// paths line up with the county layer; ZoomableGroup applies pan/zoom as an
// SVG transform on top of this, same as it does for the county paths
// <Geographies> computes internally.
function createBasePath() {
  return geoPath(geoAlbersUsa().scale(PROJECTION_SCALE).translate([MAP_WIDTH / 2, MAP_HEIGHT / 2]));
}

function computeZoomToFit(geometry: unknown): { center: [number, number]; zoom: number } | null {
  const projection = geoAlbersUsa().scale(PROJECTION_SCALE).translate([MAP_WIDTH / 2, MAP_HEIGHT / 2]);
  const path = geoPath(projection);
  const bounds = path.bounds(geometry as GeoJSON.GeoJSON);
  const [[x0, y0], [x1, y1]] = bounds;
  const dx = x1 - x0;
  const dy = y1 - y0;
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || dx === 0 || dy === 0) return null;

  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const centerLonLat = projection.invert?.([cx, cy]);
  if (!centerLonLat) return null;

  const scale = Math.min(STATE_FIT_MAX_ZOOM, 0.82 / Math.max(dx / MAP_WIDTH, dy / MAP_HEIGHT));
  return { center: centerLonLat as [number, number], zoom: Math.max(MIN_ZOOM, scale) };
}

export function WageLevelMap({
  salary,
  wageLevels,
  onCountySelect,
  selectedCountyFips,
  filterStateFips,
  filterStateName,
}: WageLevelMapProps) {
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState<[number, number]>(DEFAULT_CENTER);
  const containerRef = useRef<HTMLDivElement>(null);

  const [stateFeaturesByFips, setStateFeaturesByFips] = useState<Map<string, GeoFeatureLike> | null>(null);
  const [stateBordersMesh, setStateBordersMesh] = useState<RenderableGeoFeature | null>(null);
  const [selectedStateOutline, setSelectedStateOutline] = useState<RenderableGeoFeature | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(STATES_TOPOJSON_URL)
      .then((res) => res.json())
      .then((topology) => {
        if (cancelled) return;
        const topo = topology as Topology;
        const collection = feature(topo, topo.objects.states as GeometryCollection) as unknown as {
          features: GeoFeatureLike[];
        };
        const byFips = new Map<string, GeoFeatureLike>();
        for (const f of collection.features) {
          if (f.id != null) byFips.set(String(f.id), f);
        }
        setStateFeaturesByFips(byFips);

        const borders = mesh(topo, topo.objects.states as GeometryCollection, (a, b) => a !== b);
        const svgPath = createBasePath()(borders) ?? "";
        setStateBordersMesh({ type: "Feature", geometry: borders, properties: {}, svgPath });
      })
      .catch(() => {
        // State boundary overlay is a visual enhancement, not core
        // functionality — fail silently and keep the county-only map usable.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!filterStateFips) {
      setZoom(1);
      setCenter(DEFAULT_CENTER);
      setSelectedStateOutline(null);
      return;
    }
    const feat = stateFeaturesByFips?.get(filterStateFips);
    if (!feat) return;

    const fit = computeZoomToFit(feat.geometry);
    if (fit) {
      setZoom(fit.zoom);
      setCenter(fit.center);
    }

    // When a state is filtered, show only its own outline rather than every
    // state's borders — the full mesh is just clutter once everything else
    // on the map is dimmed.
    const svgPath = createBasePath()(feat.geometry as GeoJSON.GeoJSON) ?? "";
    setSelectedStateOutline({ ...feat, svgPath });
  }, [filterStateFips, stateFeaturesByFips]);

  const wageLevelsByFips = useMemo(() => {
    const map = new Map<string, WageLevelRow>();
    for (const row of wageLevels) map.set(row.county_fips, row);
    return map;
  }, [wageLevels]);

  function levelKeyForCounty(fips: string): string {
    const row = wageLevelsByFips.get(fips);
    if (!row) return "no-data";
    const level = getWageLevel(salary, wageLevelRowToThresholds(row));
    return level === null ? "no-data" : String(level);
  }

  function handleMouseMove(e: React.MouseEvent) {
    if (!containerRef.current || !hover) return;
    const rect = containerRef.current.getBoundingClientRect();
    setHover((prev) => (prev ? { ...prev, x: e.clientX - rect.left, y: e.clientY - rect.top } : prev));
  }

  function clampZoom(z: number) {
    return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
  }

  return (
    <div className="relative w-full overflow-hidden rounded-lg border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-border px-4 py-2.5">
        <span className="font-[family-name:var(--font-display)] text-base italic text-text">
          {filterStateName ?? "United States"}
        </span>
        <div className="flex flex-wrap gap-4 text-xs text-text-muted">
          {(["4", "3", "2", "1", "below-level-1", "no-data"] as const).map((key) => (
            <div key={key} className="flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: LEVEL_COLORS[key] }}
              />
              <span>{LEVEL_LABELS[key]}</span>
            </div>
          ))}
        </div>
      </div>

      <div
        ref={containerRef}
        className="relative w-full overflow-hidden"
        onMouseMove={handleMouseMove}
      >
        <ComposableMap
          projection="geoAlbersUsa"
          projectionConfig={{ scale: PROJECTION_SCALE }}
          width={MAP_WIDTH}
          height={MAP_HEIGHT}
          className="h-auto w-full"
          style={{ maxHeight: "78vh" }}
        >
          <ZoomableGroup
            zoom={zoom}
            center={center}
            minZoom={MIN_ZOOM}
            maxZoom={MAX_ZOOM}
            onMoveEnd={({ zoom: z, coordinates }) => {
              setZoom(z);
              setCenter(coordinates);
            }}
          >
            <Geographies geography={COUNTIES_TOPOJSON_URL}>
              {({ geographies }) =>
                geographies.map((geo) => {
                  const mapFips = geo.id as string;
                  // The map's shapes occasionally use older county
                  // boundaries than our data (see LEGACY_FIPS_ALIASES) —
                  // resolve to the FIPS our wage/LCA data actually uses.
                  const fips = resolveDataFips(mapFips, wageLevelsByFips);
                  const isSelected = fips === selectedCountyFips;
                  const isDimmed = !!filterStateFips && mapFips.slice(0, 2) !== filterStateFips;
                  const levelKey = levelKeyForCounty(fips);
                  return (
                    <Geography
                      key={geo.rsmKey}
                      geography={geo}
                      fill={LEVEL_COLORS[levelKey]}
                      stroke={isSelected ? "#f0eee6" : "#0b0d10"}
                      strokeWidth={isSelected ? 1.2 / zoom : 0.3 / zoom}
                      onMouseEnter={(e) => {
                        const rect = containerRef.current?.getBoundingClientRect();
                        setHover({
                          name: geo.properties.name,
                          state: wageLevelsByFips.get(fips)?.state ?? null,
                          levelKey,
                          fips,
                          x: rect ? e.clientX - rect.left : 0,
                          y: rect ? e.clientY - rect.top : 0,
                        });
                      }}
                      onMouseLeave={() => setHover(null)}
                      onClick={() => !isDimmed && onCountySelect?.(fips, geo.properties.name)}
                      style={{
                        default: { outline: "none", opacity: isDimmed ? 0.25 : 1 },
                        hover: {
                          outline: "none",
                          opacity: isDimmed ? 0.25 : 0.82,
                          cursor: isDimmed ? "default" : "pointer",
                        },
                        pressed: { outline: "none" },
                      }}
                    />
                  );
                })
              }
            </Geographies>

            {filterStateFips ? (
              selectedStateOutline && (
                <Geography
                  geography={selectedStateOutline}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={2.5 / zoom}
                  strokeOpacity={1}
                  strokeLinejoin="round"
                  style={{
                    default: { outline: "none", pointerEvents: "none" },
                    hover: { outline: "none", pointerEvents: "none" },
                    pressed: { outline: "none", pointerEvents: "none" },
                  }}
                />
              )
            ) : (
              stateBordersMesh && (
                <Geography
                  geography={stateBordersMesh}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={2 / zoom}
                  strokeOpacity={0.95}
                  strokeLinejoin="round"
                  style={{
                    default: { outline: "none", pointerEvents: "none" },
                    hover: { outline: "none", pointerEvents: "none" },
                    pressed: { outline: "none", pointerEvents: "none" },
                  }}
                />
              )
            )}
          </ZoomableGroup>
        </ComposableMap>

        {hover && (
          <div
            className="pointer-events-none absolute z-10 min-w-[13rem] -translate-x-1/2 -translate-y-[calc(100%+10px)] rounded-md border border-border-strong bg-surface-raised px-3 py-2.5 text-sm shadow-xl"
            style={{ left: hover.x, top: hover.y }}
          >
            <div className="font-medium text-text">
              {hover.name}
              {hover.state ? `, ${hover.state}` : ""}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xs text-text-muted">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: LEVEL_COLORS[hover.levelKey] }}
              />
              {LEVEL_LABELS[hover.levelKey]} at {formatCurrency(salary)}
            </div>

            {(() => {
              const row = wageLevelsByFips.get(hover.fips);
              if (!row) return null;
              return (
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 border-t border-border pt-2 font-mono text-xs text-text-muted">
                  {(["4", "3", "2", "1"] as const).map((lvl) => {
                    const key = `level${lvl}_wage` as keyof typeof row;
                    const value = row[key];
                    const isCurrent = hover.levelKey === lvl;
                    return (
                      <div key={lvl} className="contents">
                        <dt className={isCurrent ? "text-accent" : undefined}>Level {lvl}</dt>
                        <dd className={`text-right ${isCurrent ? "text-accent" : ""}`}>
                          {typeof value === "number" ? formatCurrency(value) : "—"}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              );
            })()}
          </div>
        )}

        <div className="absolute right-3 top-3 flex flex-col overflow-hidden rounded-md border border-border-strong bg-surface-raised shadow-lg">
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => setZoom((z) => clampZoom(z * 1.5))}
            className="flex h-8 w-8 items-center justify-center text-lg text-text hover:bg-white/5"
          >
            +
          </button>
          <div className="h-px bg-border-strong" />
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => setZoom((z) => clampZoom(z / 1.5))}
            className="flex h-8 w-8 items-center justify-center text-lg text-text hover:bg-white/5"
          >
            −
          </button>
          <div className="h-px bg-border-strong" />
          <button
            type="button"
            aria-label="Reset view"
            onClick={() => {
              setZoom(1);
              setCenter(DEFAULT_CENTER);
            }}
            className="flex h-8 w-8 items-center justify-center text-[10px] font-medium text-text-muted hover:bg-white/5"
          >
            RST
          </button>
        </div>
      </div>
    </div>
  );
}
