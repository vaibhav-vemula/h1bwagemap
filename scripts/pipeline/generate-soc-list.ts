/**
 * Extracts the SOC code + title list from the OFLC wage data zip into a
 * static JSON asset bundled with the frontend, for the occupation
 * type-ahead search (848 rows, effectively static within a wage year — no
 * need to query Supabase for this on every keystroke).
 *
 * Run: npm run pipeline:soc-list
 */
import { writeFileSync } from "node:fs";
import AdmZip from "adm-zip";

const WAGE_DATA_URL =
  "https://flag.dol.gov/sites/default/files/wages/OFLC_Wages_2025-26.zip";
const OUTPUT_PATH = "src/data/soc-codes.json";

async function main() {
  console.log(`Downloading ${WAGE_DATA_URL} ...`);
  const res = await fetch(WAGE_DATA_URL);
  if (!res.ok) throw new Error(`Failed to download: ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());

  const zip = new AdmZip(buffer);
  const entry = zip.getEntries().find((e) => e.entryName.endsWith("oes_soc_occs.csv"));
  if (!entry) throw new Error("oes_soc_occs.csv not found in zip");

  const text = entry.getData().toString("utf-8");
  const rows = text
    .split(/\r?\n/)
    .slice(1)
    .filter((l) => l.trim().length > 0)
    .map((line) => {
      const [soc, title] = line.split(",").map((f) => f.replace(/^"|"$/g, ""));
      return { soc_code: soc, title };
    });

  writeFileSync(OUTPUT_PATH, JSON.stringify(rows, null, 2) + "\n");
  console.log(`Wrote ${rows.length} SOC codes to ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
