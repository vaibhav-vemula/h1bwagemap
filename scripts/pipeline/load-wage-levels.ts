/**
 * Downloads the OFLC Prevailing Wage / OES data for wage year 2025-2026,
 * parses ALC_Export.csv (primary, area+SOC level thresholds) with
 * EDC_Export.csv merged in as a fallback for the ~1.3% of area+SOC
 * combinations with no ALC-level determination, and loads:
 *   - area_wage_levels: one row per area+SOC (the natural grain of the data)
 *   - area_counties: the area -> county fan-out, from the same zip's
 *     Geography.csv (no separate BLS/Census MSA crosswalk needed)
 *
 * Run: npm run pipeline:wages
 */
import AdmZip from "adm-zip";
import { loadCountyFipsCrosswalk, lookupFips } from "./lib/county-fips";
import { batch, createPipelinePool } from "./lib/db";

const WAGE_DATA_URL =
  "https://flag.dol.gov/sites/default/files/wages/OFLC_Wages_2025-26.zip";
const WAGE_YEAR = "2025-2026";
const HOURS_PER_YEAR = 2080;

interface WageRow {
  area: string;
  soc: string;
  level1: number | null;
  level2: number | null;
  level3: number | null;
  level4: number | null;
}

/** Splits a single CSV line into fields, respecting double-quoted fields that may contain embedded commas. */
function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (inQuotes) {
      if (char === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        current += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      fields.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  fields.push(current);
  return fields;
}

function parseCsv(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .slice(1)
    .filter((line) => line.trim().length > 0)
    .map(parseCsvLine);
}

function toNumberOrNull(value: string): number | null {
  if (value === "" || value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function annualize(hourly: number | null): number | null {
  return hourly == null ? null : Math.round(hourly * HOURS_PER_YEAR * 100) / 100;
}

async function main() {
  console.log(`Downloading ${WAGE_DATA_URL} ...`);
  const res = await fetch(WAGE_DATA_URL);
  if (!res.ok) {
    throw new Error(`Failed to download wage data: ${res.status} ${res.statusText}`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  console.log(`Downloaded ${(buffer.length / 1024 / 1024).toFixed(1)} MB, unzipping ...`);

  const zip = new AdmZip(buffer);
  const entries = zip.getEntries();
  const readEntry = (suffix: string) => {
    const entry = entries.find((e) => e.entryName.endsWith(suffix));
    if (!entry) throw new Error(`Zip entry not found: ${suffix}`);
    return entry.getData().toString("utf-8");
  };

  const alcRows = parseCsv(readEntry("ALC_Export.csv"));
  const edcRows = parseCsv(readEntry("EDC_Export.csv"));
  const geoRows = parseCsv(readEntry("Geography.csv"));
  const socRows = parseCsv(readEntry("oes_soc_occs.csv"));

  console.log(
    `Parsed ALC=${alcRows.length} EDC=${edcRows.length} Geography=${geoRows.length} SOC=${socRows.length}`,
  );

  const socTitles = new Map<string, string>();
  for (const [soc, title] of socRows) socTitles.set(soc, title);

  const edcByKey = new Map<string, string[]>();
  for (const row of edcRows) {
    const [area, soc] = row;
    edcByKey.set(`${area}|${soc}`, row);
  }

  const wageRows: WageRow[] = [];
  let blankCount = 0;
  let fallbackCount = 0;
  let stillBlankCount = 0;

  for (const alcRow of alcRows) {
    const [area, soc, , l1, l2, l3, l4] = alcRow;
    let [level1, level2, level3, level4] = [l1, l2, l3, l4].map(toNumberOrNull);

    if (level1 == null) {
      blankCount++;
      const fallback = edcByKey.get(`${area}|${soc}`);
      if (fallback) {
        const [, , , fl1, fl2, fl3, fl4] = fallback;
        [level1, level2, level3, level4] = [fl1, fl2, fl3, fl4].map(toNumberOrNull);
        fallbackCount++;
      }
      if (level1 == null) stillBlankCount++;
    }

    wageRows.push({
      area,
      soc,
      level1: annualize(level1),
      level2: annualize(level2),
      level3: annualize(level3),
      level4: annualize(level4),
    });
  }

  console.log(
    `Blank ALC rows: ${blankCount}, filled from EDC fallback: ${fallbackCount}, still blank (no data): ${stillBlankCount}`,
  );

  // Area -> counties, joined against the Census FIPS crosswalk.
  console.log("Loading county FIPS crosswalk ...");
  const crosswalk = loadCountyFipsCrosswalk();
  const areaCounties: { area_code: string; county_fips: string; state: string }[] = [];
  let unmatchedCounties = 0;

  for (const [area, , stateAb, , countyName] of geoRows) {
    const fips = lookupFips(crosswalk, stateAb, countyName);
    if (!fips) {
      unmatchedCounties++;
      continue;
    }
    areaCounties.push({ area_code: area, county_fips: fips, state: stateAb });
  }

  if (unmatchedCounties > 0) {
    console.warn(
      `WARNING: ${unmatchedCounties} of ${geoRows.length} Geography.csv county rows did not match the FIPS crosswalk.`,
    );
  }

  const pool = createPipelinePool();
  try {
    console.log(`Loading ${wageRows.length} area_wage_levels rows (wage_year=${WAGE_YEAR}) ...`);
    await pool.query("delete from area_wage_levels where wage_year = $1", [WAGE_YEAR]);

    for (const chunk of batch(wageRows, 1000)) {
      const values: unknown[] = [];
      const placeholders = chunk
        .map((row, i) => {
          const base = i * 8;
          values.push(
            row.area,
            row.soc,
            socTitles.get(row.soc) ?? row.soc,
            WAGE_YEAR,
            row.level1,
            row.level2,
            row.level3,
            row.level4,
          );
          return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8})`;
        })
        .join(", ");

      await pool.query(
        `insert into area_wage_levels (area_code, soc_code, soc_title, wage_year, level1_wage, level2_wage, level3_wage, level4_wage)
         values ${placeholders}
         on conflict (area_code, soc_code, wage_year) do update set
           soc_title = excluded.soc_title,
           level1_wage = excluded.level1_wage,
           level2_wage = excluded.level2_wage,
           level3_wage = excluded.level3_wage,
           level4_wage = excluded.level4_wage`,
        values,
      );
    }

    console.log(`Loading ${areaCounties.length} area_counties rows ...`);
    await pool.query("delete from area_counties");

    for (const chunk of batch(areaCounties, 2000)) {
      const values: unknown[] = [];
      const placeholders = chunk
        .map((row, i) => {
          const base = i * 3;
          values.push(row.area_code, row.county_fips, row.state);
          return `($${base + 1}, $${base + 2}, $${base + 3})`;
        })
        .join(", ");

      await pool.query(
        `insert into area_counties (area_code, county_fips, state)
         values ${placeholders}
         on conflict (area_code, county_fips) do update set state = excluded.state`,
        values,
      );
    }

    console.log("Done.");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
