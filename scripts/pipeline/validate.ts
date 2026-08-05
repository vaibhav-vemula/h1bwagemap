/**
 * Post-load sanity checks for the data pipeline, per the design spec's
 * testing section: row counts within expected bounds, no null FIPS/SOC
 * codes where required, and spot-checks against a few known published DOL
 * wage thresholds. Run this after any pipeline:wages / pipeline:lca refresh
 * before treating the data as production-ready.
 *
 * Run: npm run pipeline:validate
 */
import { createPipelinePool } from "./lib/db";

interface Check {
  name: string;
  run: (pool: ReturnType<typeof createPipelinePool>) => Promise<{ pass: boolean; detail: string }>;
}

const checks: Check[] = [
  {
    // area_wage_levels retains prior wage years alongside the current one
    // (queries.ts filters by wage_year), so this must scope to the current
    // year rather than counting the whole table.
    name: "area_wage_levels row count for the current wage year is in the expected range (440K-460K)",
    run: async (pool) => {
      const { rows } = await pool.query(
        "select count(*)::int as n from area_wage_levels where wage_year = '2026-2027'",
      );
      const n = rows[0].n;
      return { pass: n >= 440_000 && n <= 460_000, detail: `count=${n}` };
    },
  },
  {
    name: "area_wage_levels has no null soc_code or wage_year",
    run: async (pool) => {
      const { rows } = await pool.query(
        "select count(*)::int as n from area_wage_levels where soc_code is null or wage_year is null",
      );
      return { pass: rows[0].n === 0, detail: `null_rows=${rows[0].n}` };
    },
  },
  {
    name: "area_counties has no null county_fips or state",
    run: async (pool) => {
      const { rows } = await pool.query(
        "select count(*)::int as n from area_counties where county_fips is null or state is null",
      );
      return { pass: rows[0].n === 0, detail: `null_rows=${rows[0].n}` };
    },
  },
  {
    name: "wage_levels view resolves for a known county (San Francisco, CA)",
    run: async (pool) => {
      const { rows } = await pool.query(
        "select level1_wage, level4_wage from wage_levels where county_fips = '06075' and soc_code = '15-1252' and wage_year = '2026-2027'",
      );
      const row = rows[0];
      const pass = !!row && row.level1_wage > 100_000 && row.level4_wage > row.level1_wage;
      return { pass, detail: row ? `level1=${row.level1_wage} level4=${row.level4_wage}` : "no row" };
    },
  },
  {
    // DOL publishes LCA disclosure data quarterly within a fiscal year; until
    // all 4 FY2026 quarters are out, this only reflects however many have
    // been loaded so far (see load-lca-filings.ts), hence the wide range.
    name: "lca_filings row count is in a plausible range for 1-4 quarters of H-1B-only filings (50K-700K)",
    run: async (pool) => {
      const { rows } = await pool.query("select count(*)::int as n from lca_filings where filing_year = 'FY2026'");
      const n = rows[0].n;
      return { pass: n >= 50_000 && n <= 700_000, detail: `count=${n}` };
    },
  },
  {
    name: "lca_filings has no null employer_name or soc_code",
    run: async (pool) => {
      const { rows } = await pool.query(
        "select count(*)::int as n from lca_filings where employer_name is null or soc_code is null",
      );
      return { pass: rows[0].n === 0, detail: `null_rows=${rows[0].n}` };
    },
  },
  {
    name: "lca_filings worksite_county_fips is resolved for at least 95% of rows",
    run: async (pool) => {
      const { rows } = await pool.query(
        "select count(*)::int as total, count(*) filter (where worksite_county_fips is not null)::int as resolved from lca_filings where filing_year = 'FY2026'",
      );
      const { total, resolved } = rows[0];
      const rate = resolved / total;
      return { pass: rate >= 0.95, detail: `resolved=${resolved}/${total} (${(rate * 100).toFixed(1)}%)` };
    },
  },
];

async function main() {
  const pool = createPipelinePool();
  let allPassed = true;

  try {
    for (const check of checks) {
      const { pass, detail } = await check.run(pool);
      allPassed &&= pass;
      console.log(`${pass ? "PASS" : "FAIL"}  ${check.name} (${detail})`);
    }
  } finally {
    await pool.end();
  }

  if (!allPassed) {
    console.error("\nOne or more validation checks failed.");
    process.exit(1);
  }
  console.log("\nAll validation checks passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
