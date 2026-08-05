/**
 * Downloads the quarterly FY2026 LCA disclosure files (H-1B, H-1B1, E-3
 * combined; filtered here to H-1B only), streams each with exceljs's
 * WorkbookReader (files run 80-145MB, too large to parse fully in memory),
 * and bulk-loads into lca_filings. Quarters DOL hasn't published yet are
 * skipped (404) rather than failing the run — rerun this script as later
 * quarters become available to backfill them.
 *
 * Run: npm run pipeline:lca
 */
import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import ExcelJS from "exceljs";
import { loadCountyFipsCrosswalk, loadZipFipsCrosswalk } from "./lib/county-fips";
import { batch, createPipelinePool } from "./lib/db";
import { lookupWorksiteFips } from "./lib/lca-county-lookup";

const FILING_YEAR = "FY2026";
const QUARTERS = ["Q1", "Q2", "Q3", "Q4"];
const BASE_URL = "https://www.dol.gov/sites/dolgov/files/ETA/oflc/pdfs";

interface ParsedRow {
  case_number: string;
  employer_name: string;
  worksite_county_fips: string | null;
  soc_code: string;
  wage_offered: number | null;
  wage_unit: string | null;
  filing_year: string;
  case_status: string | null;
}

interface Crosswalks {
  county: ReturnType<typeof loadCountyFipsCrosswalk>;
  zip: ReturnType<typeof loadZipFipsCrosswalk>;
}

/** Returns false (without writing destPath) if DOL hasn't published this quarter yet. */
async function downloadToFile(url: string, destPath: string): Promise<boolean> {
  const res = await fetch(url);
  if (res.status === 404) return false;
  if (!res.ok || !res.body) {
    throw new Error(`Failed to download ${url}: ${res.status} ${res.statusText}`);
  }
  await pipeline(Readable.fromWeb(res.body as never), createWriteStream(destPath));
  return true;
}

function excelValueToString(v: unknown): string | null {
  if (v == null) return null;
  if (typeof v === "object" && v !== null && "result" in (v as object)) {
    return String((v as { result: unknown }).result ?? "");
  }
  return String(v);
}

function excelValueToNumber(v: unknown): number | null {
  const s = excelValueToString(v);
  if (s == null || s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export async function parseQuarterFile(filePath: string, crosswalks: Crosswalks) {
  const rows: ParsedRow[] = [];
  let headerIndex: Map<string, number> | null = null;
  let totalRows = 0;
  let h1bRows = 0;
  let unresolvedCounty = 0;

  const workbookReader = new ExcelJS.stream.xlsx.WorkbookReader(filePath, {});

  for await (const worksheet of workbookReader) {
    for await (const row of worksheet) {
      totalRows++;
      const values = row.values as unknown[];

      if (headerIndex === null) {
        headerIndex = new Map();
        values.forEach((v, i) => {
          if (v != null) headerIndex!.set(String(v), i);
        });
        continue;
      }

      const get = (col: string) => (headerIndex!.has(col) ? values[headerIndex!.get(col)!] : null);

      const visaClass = excelValueToString(get("VISA_CLASS"));
      if (visaClass !== "H-1B") continue;
      h1bRows++;

      const caseNumber = excelValueToString(get("CASE_NUMBER"));
      const employerName = excelValueToString(get("EMPLOYER_NAME"));
      const rawSocCode = excelValueToString(get("SOC_CODE"));
      if (!caseNumber || !employerName || !rawSocCode) continue;

      // LCA data uses O*NET-style SOC codes with a trailing detail suffix
      // (e.g. "15-1252.00"); wage data uses the base 6-digit SOC code.
      const socCode = rawSocCode.split(".")[0];

      const worksiteState = excelValueToString(get("WORKSITE_STATE"));
      const worksiteCounty = excelValueToString(get("WORKSITE_COUNTY"));
      const worksitePostalCode = excelValueToString(get("WORKSITE_POSTAL_CODE"));
      const worksiteCity = excelValueToString(get("WORKSITE_CITY"));

      let worksiteFips: string | null = null;
      if (worksiteState) {
        worksiteFips = lookupWorksiteFips(
          crosswalks.county,
          crosswalks.zip,
          worksiteState,
          worksiteCounty,
          worksitePostalCode,
          worksiteCity,
        );
        if (!worksiteFips) unresolvedCounty++;
      }

      rows.push({
        case_number: caseNumber,
        employer_name: employerName,
        worksite_county_fips: worksiteFips,
        soc_code: socCode,
        wage_offered: excelValueToNumber(get("WAGE_RATE_OF_PAY_FROM")),
        wage_unit: excelValueToString(get("WAGE_UNIT_OF_PAY")),
        filing_year: FILING_YEAR,
        case_status: excelValueToString(get("CASE_STATUS")),
      });
    }
  }

  console.log(
    `  Parsed ${totalRows} rows, ${h1bRows} H-1B, ${rows.length} kept, ${unresolvedCounty} with unresolved worksite county`,
  );
  return rows;
}

async function loadRows(rows: ParsedRow[]) {
  const pool = createPipelinePool();
  try {
    for (const chunk of batch(rows, 500)) {
      const values: unknown[] = [];
      const placeholders = chunk
        .map((row, i) => {
          const base = i * 8;
          values.push(
            row.case_number,
            row.employer_name,
            row.worksite_county_fips,
            row.soc_code,
            row.wage_offered,
            row.wage_unit,
            row.filing_year,
            row.case_status,
          );
          return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8})`;
        })
        .join(", ");

      await pool.query(
        `insert into lca_filings (case_number, employer_name, worksite_county_fips, soc_code, wage_offered, wage_unit, filing_year, case_status)
         values ${placeholders}
         on conflict (case_number) do update set
           employer_name = excluded.employer_name,
           worksite_county_fips = excluded.worksite_county_fips,
           soc_code = excluded.soc_code,
           wage_offered = excluded.wage_offered,
           wage_unit = excluded.wage_unit,
           case_status = excluded.case_status`,
        values,
      );
    }
  } finally {
    await pool.end();
  }
}

async function main() {
  const crosswalks: Crosswalks = {
    county: loadCountyFipsCrosswalk(),
    zip: loadZipFipsCrosswalk(),
  };
  const tmpDir = await mkdtemp(path.join(tmpdir(), "lca-fy2026-"));

  try {
    const pool = createPipelinePool();
    console.log(`Clearing existing ${FILING_YEAR} rows ...`);
    await pool.query("delete from lca_filings where filing_year = $1", [FILING_YEAR]);
    await pool.end();

    for (const quarter of QUARTERS) {
      const url = `${BASE_URL}/LCA_Disclosure_Data_${FILING_YEAR}_${quarter}.xlsx`;
      const filePath = path.join(tmpDir, `${quarter}.xlsx`);
      console.log(`Downloading ${quarter}: ${url}`);
      const downloaded = await downloadToFile(url, filePath);
      if (!downloaded) {
        console.log(`  ${quarter} not published by DOL yet, skipping.`);
        continue;
      }

      console.log(`Parsing ${quarter} ...`);
      const rows = await parseQuarterFile(filePath, crosswalks);

      console.log(`Loading ${rows.length} rows from ${quarter} ...`);
      await loadRows(rows);

      await rm(filePath, { force: true });
    }

    console.log("Done.");
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

// Guard so importing parseQuarterFile (e.g. from a test/debug script) doesn't
// also kick off a full download-and-load run as a side effect.
const isMainModule = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (isMainModule) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
