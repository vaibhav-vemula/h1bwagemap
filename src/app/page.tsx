"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { WageLevelMap } from "@/components/map/WageLevelMap";
import { OccupationSearch } from "@/components/search/OccupationSearch";
import { StateFilter } from "@/components/search/StateFilter";
import { NextLevelComparison } from "@/components/wage/NextLevelComparison";
import { SponsorInsightsPanel } from "@/components/sponsors/SponsorInsightsPanel";
import { ErrorBanner } from "@/components/ErrorBanner";
import type { WageLevelRow } from "@/lib/types";
import type { SponsorSummary } from "@/lib/queries";
import states from "@/data/states.json";

const DEFAULT_SALARY = "100000";
const DEFAULT_SOC_CODE = "15-1252";
const DEFAULT_SOC_TITLE = "Software Developers";

export default function Home() {
  const [salaryInput, setSalaryInput] = useState(DEFAULT_SALARY);
  const [socCode, setSocCode] = useState<string | null>(DEFAULT_SOC_CODE);
  const [socTitle, setSocTitle] = useState<string | null>(DEFAULT_SOC_TITLE);

  const [wageLevels, setWageLevels] = useState<WageLevelRow[]>([]);
  const [wageLevelsLoading, setWageLevelsLoading] = useState(false);
  const [wageLevelsError, setWageLevelsError] = useState<string | null>(null);

  const [selectedCountyFips, setSelectedCountyFips] = useState<string | null>(null);
  const [selectedCountyLabel, setSelectedCountyLabel] = useState<string | null>(null);

  const [filterStateFips, setFilterStateFips] = useState<string | null>(null);
  const filterStateName = useMemo(
    () => states.find((s) => s.fips === filterStateFips)?.name ?? null,
    [filterStateFips],
  );

  const [sponsors, setSponsors] = useState<SponsorSummary[] | null>(null);
  const [sponsorsLoading, setSponsorsLoading] = useState(false);
  const [sponsorsError, setSponsorsError] = useState<string | null>(null);

  const salary = Number(salaryInput) || 0;

  const wageLevelsByFips = useMemo(() => {
    const map = new Map<string, WageLevelRow>();
    for (const row of wageLevels) map.set(row.county_fips, row);
    return map;
  }, [wageLevels]);

  const fetchWageLevels = useCallback((soc: string) => {
    setWageLevelsLoading(true);
    setWageLevelsError(null);
    fetch(`/api/wage-levels?soc=${encodeURIComponent(soc)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error((await res.json()).error ?? "Failed to load wage data");
        return res.json();
      })
      .then((data) => setWageLevels(data.rows))
      .catch((err) => setWageLevelsError(err.message))
      .finally(() => setWageLevelsLoading(false));
  }, []);

  useEffect(() => {
    if (socCode) fetchWageLevels(socCode);
  }, [socCode, fetchWageLevels]);

  const fetchSponsors = useCallback((countyFips: string, soc: string) => {
    setSponsorsLoading(true);
    setSponsorsError(null);
    fetch(`/api/sponsors?county=${encodeURIComponent(countyFips)}&soc=${encodeURIComponent(soc)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error((await res.json()).error ?? "Failed to load sponsor data");
        return res.json();
      })
      .then((data) => setSponsors(data.sponsors))
      .catch((err) => setSponsorsError(err.message))
      .finally(() => setSponsorsLoading(false));
  }, []);

  useEffect(() => {
    if (selectedCountyFips && socCode) fetchSponsors(selectedCountyFips, socCode);
  }, [selectedCountyFips, socCode, fetchSponsors]);

  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-border">
        <div className="mx-auto w-full max-w-[2000px] px-6 py-6 lg:px-10">
          <div className="flex items-baseline gap-3">
            <h1 className="font-[family-name:var(--font-display)] text-3xl font-semibold italic tracking-tight text-text">
              H1B Wage Level Explorer
            </h1>
            <span className="hidden font-mono text-xs text-text-faint sm:inline">WY 2026–27</span>
          </div>
          <p className="mt-1 text-sm text-text-muted">
            Official OFLC / Department of Labor prevailing wage data — see where a salary lands, what it takes to
            reach the next level, and who&apos;s sponsoring H-1Bs there.
          </p>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[2000px] px-6 py-8 lg:px-10">
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:max-w-4xl">
          <div>
            <label className="mb-1 block text-sm font-medium text-text" htmlFor="salary">
              Annual salary (USD)
            </label>
            <input
              id="salary"
              type="number"
              min={0}
              step={1000}
              value={salaryInput}
              onChange={(e) => setSalaryInput(e.target.value)}
              className="w-full rounded-md border border-border bg-surface px-3 py-2 font-mono text-sm text-text placeholder:text-text-faint"
            />
          </div>
          <OccupationSearch
            value={socCode}
            onChange={(soc, title) => {
              setSocCode(soc);
              setSocTitle(title);
              setSelectedCountyFips(null);
              setSelectedCountyLabel(null);
              setSponsors(null);
            }}
          />
          <StateFilter value={filterStateFips} onChange={setFilterStateFips} />
        </div>

        {wageLevelsError && (
          <div className="mb-4">
            <ErrorBanner
              message={wageLevelsError}
              onRetry={() => socCode && fetchWageLevels(socCode)}
              onDismiss={() => setWageLevelsError(null)}
            />
          </div>
        )}
        {sponsorsError && (
          <div className="mb-4">
            <ErrorBanner
              message={sponsorsError}
              onRetry={() => selectedCountyFips && socCode && fetchSponsors(selectedCountyFips, socCode)}
              onDismiss={() => setSponsorsError(null)}
            />
          </div>
        )}

        {!socCode && (
          <div className="rounded-lg border border-dashed border-border p-16 text-center text-sm text-text-muted">
            Search for an occupation above to see wage levels across US counties.
          </div>
        )}

        {socCode && (
          <div className="space-y-10">
            <section>
              <div className="mb-3 flex items-baseline justify-between">
                <h2 className="font-[family-name:var(--font-display)] text-xl text-text">
                  {socTitle} at {salary ? salary.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }) : "$0"}
                </h2>
                {wageLevelsLoading && <span className="text-xs text-text-faint">Loading…</span>}
              </div>
              <WageLevelMap
                salary={salary}
                wageLevels={wageLevels}
                selectedCountyFips={selectedCountyFips}
                filterStateFips={filterStateFips}
                filterStateName={filterStateName}
                onCountySelect={(fips, name) => {
                  setSelectedCountyFips(fips);
                  const row = wageLevelsByFips.get(fips);
                  setSelectedCountyLabel(row ? `${name}, ${row.state}` : name);
                }}
              />
              <p className="mt-2 text-xs text-text-faint">
                Scroll to zoom, drag to pan, or use the controls in the top-right corner. Click a county for details.
              </p>
            </section>

            <section>
              <h2 className="mb-3 font-[family-name:var(--font-display)] text-xl text-text">Gap to next wage level</h2>
              <NextLevelComparison
                salary={salary}
                wageLevelsByFips={wageLevelsByFips}
                primaryCountyFips={selectedCountyFips}
                primaryCountyLabel={selectedCountyLabel}
              />
            </section>

            <section>
              <h2 className="mb-3 font-[family-name:var(--font-display)] text-xl text-text">Who&apos;s sponsoring here</h2>
              <SponsorInsightsPanel
                countyLabel={selectedCountyLabel}
                occupationLabel={socTitle}
                sponsors={sponsors}
                isLoading={sponsorsLoading}
              />
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
