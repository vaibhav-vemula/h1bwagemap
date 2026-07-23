import type { CountyFipsCrosswalk, ZipFipsCrosswalk } from "./county-fips";
import { lookupFips, lookupFipsByZip } from "./county-fips";

/**
 * Resolves an LCA worksite to a county FIPS code via three tiers, since
 * WORKSITE_COUNTY is blank for a large share of rows in some quarters
 * (observed: ~83% blank in FY2025 Q4):
 *   1. WORKSITE_COUNTY name (when present) against the county crosswalk.
 *   2. WORKSITE_POSTAL_CODE against the ZIP->county crosswalk (populated
 *      almost universally, even when county is blank).
 *   3. WORKSITE_CITY as an independent-city name (e.g. "Chesapeake" -> VA's
 *      "Chesapeake city"), for the handful of states with city/county
 *      equivalents.
 */
export function lookupWorksiteFips(
  countyCrosswalk: CountyFipsCrosswalk,
  zipCrosswalk: ZipFipsCrosswalk,
  state: string,
  county: string | null | undefined,
  postalCode: string | null | undefined,
  city: string | null | undefined,
): string | null {
  if (county) {
    const fips = lookupFips(countyCrosswalk, state, county);
    if (fips) return fips;
  }
  const byZip = lookupFipsByZip(zipCrosswalk, postalCode);
  if (byZip) return byZip;
  if (city) {
    const fips = lookupFips(countyCrosswalk, state, `${city} city`);
    if (fips) return fips;
  }
  return null;
}
