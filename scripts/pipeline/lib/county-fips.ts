import { readFileSync } from "node:fs";
import path from "node:path";

const REFERENCE_FILE = path.resolve(
  process.cwd(),
  "data/reference/national_county.txt",
);

// Connecticut moved from 8 counties to 9 "Planning Regions" as its official
// statistical geography in 2022; the standard Census county file still lists
// the old counties (marked non-functioning) rather than the new FIPS codes
// OFLC's data actually uses. Sourced from the 2023 Census Gazetteer
// (data/reference/ct_planning_regions_2023.txt).
const CT_PLANNING_REGIONS_FILE = path.resolve(
  process.cwd(),
  "data/reference/ct_planning_regions_2023.txt",
);

// LCA disclosure data leaves WORKSITE_COUNTY blank for a large share of rows
// in some quarters (observed: ~83% blank in FY2025 Q4), but WORKSITE_POSTAL_CODE
// is populated almost universally. This Census ZCTA->county relationship file
// (largest land-area-overlap county per ZIP) is the fallback for those rows.
const ZIP_TO_COUNTY_FILE = path.resolve(
  process.cwd(),
  "data/reference/zip_to_county_fips.csv",
);

const COUNTY_SUFFIXES = [
  " county",
  " parish",
  " borough",
  " census area",
  " municipality",
  " planning region",
  " city and borough",
];

function normalizeCountyName(name: string): string {
  let normalized = name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, ""); // strip accents, e.g. "Doña Ana" -> "dona ana"
  for (const suffix of COUNTY_SUFFIXES) {
    if (normalized.endsWith(suffix)) {
      normalized = normalized.slice(0, -suffix.length);
      break;
    }
  }
  return normalized.replace(/^st\./, "saint").replace(/^st /, "saint ").trim();
}

export type CountyFipsCrosswalk = Map<string, string>;
export type ZipFipsCrosswalk = Map<string, string>;

function addEntry(map: CountyFipsCrosswalk, state: string, countyName: string, fips: string) {
  const key = `${state.toUpperCase()}|${normalizeCountyName(countyName)}`;
  map.set(key, fips);
}

/** Loads the Census county reference files into a `"STATE|normalized name" -> fips` map. */
export function loadCountyFipsCrosswalk(): CountyFipsCrosswalk {
  const raw = readFileSync(REFERENCE_FILE, "utf-8");
  const map: CountyFipsCrosswalk = new Map();

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("STATE|")) continue;
    const [state, stateFp, countyFp, , countyName] = trimmed.split("|");
    if (!state || !stateFp || !countyFp || !countyName) continue;
    addEntry(map, state, countyName, `${stateFp}${countyFp}`);
  }

  const ctRaw = readFileSync(CT_PLANNING_REGIONS_FILE, "utf-8");
  for (const line of ctRaw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("USPS")) continue;
    const [usps, geoid, , name] = trimmed.split("\t");
    if (!usps || !geoid || !name) continue;
    addEntry(map, usps, name, geoid);
  }

  return map;
}

/** Loads the ZIP -> county FIPS fallback crosswalk (data/reference/zip_to_county_fips.csv). */
export function loadZipFipsCrosswalk(): ZipFipsCrosswalk {
  const raw = readFileSync(ZIP_TO_COUNTY_FILE, "utf-8");
  const map: ZipFipsCrosswalk = new Map();

  for (const line of raw.split(/\r?\n/).slice(1)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const [zip, fips] = trimmed.split(",");
    if (zip && fips) map.set(zip, fips);
  }
  return map;
}

/** Looks up a FIPS code by 5-digit ZIP code (first 5 digits only). Returns null if not found. */
export function lookupFipsByZip(crosswalk: ZipFipsCrosswalk, zip: string | null | undefined): string | null {
  if (!zip) return null;
  const zip5 = zip.trim().slice(0, 5);
  return crosswalk.get(zip5) ?? null;
}

/**
 * Looks up a FIPS code by state abbreviation + free-text county/area name.
 * Falls back to a whitespace-insensitive match to cover spelling variants
 * like "La Salle Parish" (Census) vs "LaSalle Parish" (OFLC). Returns null
 * if not found under either form.
 */
export function lookupFips(
  crosswalk: CountyFipsCrosswalk,
  state: string,
  countyName: string,
): string | null {
  const key = `${state.toUpperCase()}|${normalizeCountyName(countyName)}`;
  const direct = crosswalk.get(key);
  if (direct) return direct;

  const collapsedTarget = key.replace(/\s+/g, "");
  for (const [k, fips] of crosswalk) {
    if (k.replace(/\s+/g, "") === collapsedTarget) return fips;
  }
  return null;
}
