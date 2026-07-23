import type { WageLevelRow } from "@/lib/types";
import { CountyWageCard } from "./CountyWageCard";

interface NextLevelComparisonProps {
  salary: number;
  wageLevelsByFips: Map<string, WageLevelRow>;
  primaryCountyFips: string | null;
  primaryCountyLabel: string | null;
}

export function NextLevelComparison({
  salary,
  wageLevelsByFips,
  primaryCountyFips,
  primaryCountyLabel,
}: NextLevelComparisonProps) {
  if (!primaryCountyFips) {
    return (
      <div className="rounded-lg border border-dashed border-border p-4 text-sm text-text-muted">
        Click a county on the map to see its wage level and gap to the next level.
      </div>
    );
  }

  return (
    <div className="max-w-sm">
      <CountyWageCard
        label={primaryCountyLabel ?? "Selected county"}
        salary={salary}
        row={wageLevelsByFips.get(primaryCountyFips) ?? null}
      />
    </div>
  );
}
