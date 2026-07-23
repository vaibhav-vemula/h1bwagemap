/**
 * Builds a static county list (fips, name, state) for the county search
 * dropdown, from the same Census reference files the pipeline's FIPS
 * crosswalk uses. Static because US counties essentially never change.
 *
 * Run: npm run pipeline:county-list
 */
import { writeFileSync } from "node:fs";
import { readFileSync } from "node:fs";
import path from "node:path";

interface CountyEntry {
  fips: string;
  name: string;
  state: string;
}

function main() {
  const entries: CountyEntry[] = [];

  const raw = readFileSync(path.resolve("data/reference/national_county.txt"), "utf-8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("STATE|")) continue;
    const [state, stateFp, countyFp, , countyName] = trimmed.split("|");
    if (!state || !stateFp || !countyFp || !countyName) continue;
    entries.push({ fips: `${stateFp}${countyFp}`, name: countyName, state });
  }

  const ctRaw = readFileSync(path.resolve("data/reference/ct_planning_regions_2023.txt"), "utf-8");
  for (const line of ctRaw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("USPS")) continue;
    const [usps, geoid, , name] = trimmed.split("\t");
    if (!usps || !geoid || !name) continue;
    entries.push({ fips: geoid, name, state: usps });
  }

  // Drop the pre-2022 CT counties (superseded by planning regions above) to
  // avoid duplicate/stale entries in the search dropdown.
  const filtered = entries.filter((e) => !(e.state === "CT" && e.fips.startsWith("09") && e.fips.length === 5 && Number(e.fips.slice(2)) < 100));

  filtered.sort((a, b) => a.state.localeCompare(b.state) || a.name.localeCompare(b.name));

  writeFileSync("src/data/counties.json", JSON.stringify(filtered, null, 2) + "\n");
  console.log(`Wrote ${filtered.length} counties to src/data/counties.json`);
}

main();
