import type { WageLevelRow } from "@/lib/types";
import { getGapToNextLevel, getWageLevel, wageLevelRowToThresholds } from "@/lib/wage-level";

interface CountyWageCardProps {
  label: string;
  salary: number;
  row: WageLevelRow | null;
}

function formatCurrency(n: number): string {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

export function CountyWageCard({ label, salary, row }: CountyWageCardProps) {
  if (!row) {
    return (
      <div className="rounded-lg border border-border bg-surface p-4">
        <div className="text-sm font-medium text-text">{label}</div>
        <div className="mt-2 text-sm text-text-muted">No wage data for this county + occupation.</div>
      </div>
    );
  }

  const thresholds = wageLevelRowToThresholds(row);
  const level = getWageLevel(salary, thresholds);
  const gap = getGapToNextLevel(salary, thresholds);
  const levelLabel = level === null ? "No data" : level === "below-level-1" ? "Below Level 1" : `Level ${level}`;

  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <div className="text-sm font-medium text-text">{label}</div>
      <div className="mt-1 font-[family-name:var(--font-display)] text-3xl italic text-accent">{levelLabel}</div>

      {gap && (
        <div className="mt-2 font-mono text-sm text-text-muted">
          {formatCurrency(gap.dollarGap)} ({gap.percentGap.toFixed(1)}%) more reaches Level {gap.nextLevel}
        </div>
      )}
      {!gap && level === 4 && (
        <div className="mt-2 text-sm text-text-muted">Already at the top wage level.</div>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1 border-t border-border pt-3 font-mono text-xs text-text-muted">
        <dt>Level 1</dt>
        <dd className="text-right">{row.level1_wage != null ? formatCurrency(row.level1_wage) : "—"}</dd>
        <dt>Level 2</dt>
        <dd className="text-right">{row.level2_wage != null ? formatCurrency(row.level2_wage) : "—"}</dd>
        <dt>Level 3</dt>
        <dd className="text-right">{row.level3_wage != null ? formatCurrency(row.level3_wage) : "—"}</dd>
        <dt>Level 4</dt>
        <dd className="text-right">{row.level4_wage != null ? formatCurrency(row.level4_wage) : "—"}</dd>
      </dl>
    </div>
  );
}
