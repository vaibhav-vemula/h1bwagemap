import { createClient } from "./supabase/server";
import type { WageLevelRow } from "./types";

export const WAGE_YEAR = "2026-2027";
export const LCA_FILING_YEAR = "FY2026";

// Supabase/PostgREST caps a single request at 1000 rows by default; both
// queries below can return more than that (wage_levels: ~3,200 counties per
// occupation; lca_filings: popular county+occupation combos can exceed 1000
// filings), so we page through with .range() until a page comes back short.
const PAGE_SIZE = 1000;

async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const results: T[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    results.push(...page);
    if (page.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return results;
}

export async function getWageLevelsForOccupation(socCode: string): Promise<WageLevelRow[]> {
  const supabase = await createClient();

  return fetchAllPages<WageLevelRow>((from, to) =>
    supabase
      .from("wage_levels")
      .select("county_fips, state, soc_code, soc_title, wage_year, level1_wage, level2_wage, level3_wage, level4_wage")
      .eq("soc_code", socCode)
      .eq("wage_year", WAGE_YEAR)
      // .range() pagination requires a deterministic order — without one,
      // Postgres doesn't guarantee stable row order across separate page
      // requests, which can silently duplicate or drop rows at page edges.
      .order("county_fips")
      .range(from, to),
  ).catch((err) => {
    throw new Error(`Failed to load wage levels: ${err.message}`);
  });
}

export interface SponsorSummary {
  employer_name: string;
  filing_count: number;
  min_wage: number | null;
  max_wage: number | null;
}

interface LcaFilingWageRow {
  case_number: string;
  employer_name: string;
  wage_offered: number | null;
  wage_unit: string | null;
}

// LCA filings report wage_offered in whatever unit the employer filed under
// (WAGE_UNIT_OF_PAY); mixing raw hourly and annual figures in one min/max
// range would be misleading (e.g. "$75.96 - $442,000"), so normalize to an
// annual figure before aggregating.
const ANNUALIZE_MULTIPLIER: Record<string, number> = {
  Year: 1,
  Month: 12,
  "Bi-Weekly": 26,
  Week: 52,
  Hour: 2080,
};

// LCA disclosure data has a recurring data-entry error: filers enter an
// already-annual salary (e.g. 229000) but pick the wrong WAGE_UNIT_OF_PAY
// (seen in the wild under Month, Week, and Hour), which then annualizes to
// a nonsense figure (229000 * 12 = $2.7M+). No genuine H-1B prevailing wage
// is anywhere near this range, so cap the annualized figure and exclude
// implausible values from the displayed range (the filing is still counted).
const MAX_PLAUSIBLE_ANNUAL_WAGE = 2_000_000;

function toAnnualWage(wageOffered: number | null, wageUnit: string | null): number | null {
  if (wageOffered == null || !wageUnit) return null;
  const multiplier = ANNUALIZE_MULTIPLIER[wageUnit];
  if (multiplier == null) return null;
  const annual = wageOffered * multiplier;
  return annual > MAX_PLAUSIBLE_ANNUAL_WAGE ? null : annual;
}

export async function getSponsorInsights(
  countyFips: string,
  socCode: string,
): Promise<SponsorSummary[]> {
  const supabase = await createClient();

  const rows = await fetchAllPages<LcaFilingWageRow>((from, to) =>
    supabase
      .from("lca_filings")
      .select("case_number, employer_name, wage_offered, wage_unit")
      .eq("worksite_county_fips", countyFips)
      .eq("soc_code", socCode)
      .eq("filing_year", LCA_FILING_YEAR)
      .eq("case_status", "Certified")
      // See getWageLevelsForOccupation for why .order() is required with .range().
      .order("case_number")
      .range(from, to),
  ).catch((err) => {
    throw new Error(`Failed to load sponsor insights: ${err.message}`);
  });

  // case_number is lca_filings' primary key, so this also guards against any
  // residual pagination overlap producing a double-counted filing.
  const seenCaseNumbers = new Set<string>();
  const byEmployer = new Map<string, { count: number; min: number | null; max: number | null }>();
  for (const row of rows) {
    if (seenCaseNumbers.has(row.case_number)) continue;
    seenCaseNumbers.add(row.case_number);
    const existing = byEmployer.get(row.employer_name) ?? { count: 0, min: null, max: null };
    existing.count += 1;
    const annualWage = toAnnualWage(row.wage_offered, row.wage_unit);
    if (annualWage != null) {
      existing.min = existing.min == null ? annualWage : Math.min(existing.min, annualWage);
      existing.max = existing.max == null ? annualWage : Math.max(existing.max, annualWage);
    }
    byEmployer.set(row.employer_name, existing);
  }

  return [...byEmployer.entries()]
    .map(([employer_name, v]) => ({
      employer_name,
      filing_count: v.count,
      min_wage: v.min,
      max_wage: v.max,
    }))
    .sort((a, b) => b.filing_count - a.filing_count);
}
