import type { SponsorSummary } from "@/lib/queries";

interface SponsorInsightsPanelProps {
  countyLabel: string | null;
  occupationLabel: string | null;
  sponsors: SponsorSummary[] | null;
  isLoading: boolean;
}

function formatCurrency(n: number): string {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

export function SponsorInsightsPanel({
  countyLabel,
  occupationLabel,
  sponsors,
  isLoading,
}: SponsorInsightsPanelProps) {
  if (!countyLabel || !occupationLabel) {
    return (
      <div className="rounded-lg border border-dashed border-border p-4 text-sm text-text-muted">
        Select a county and occupation to see which employers filed H-1B petitions there.
      </div>
    );
  }

  if (isLoading) {
    return <div className="rounded-lg border border-border bg-surface p-4 text-sm text-text-muted">Loading sponsors…</div>;
  }

  if (!sponsors || sponsors.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-surface p-4 text-sm text-text-muted">
        No filings found for this combination.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <div className="border-b border-border bg-surface px-4 py-2 text-sm font-medium text-text">
        Employers sponsoring {occupationLabel} in {countyLabel} (FY2026)
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-text-muted">
            <tr>
              <th className="px-4 py-2 font-medium">Employer</th>
              <th className="px-4 py-2 font-medium">Filings</th>
              <th className="px-4 py-2 font-medium">Wage range</th>
            </tr>
          </thead>
          <tbody>
            {sponsors.slice(0, 25).map((s) => (
              <tr key={s.employer_name} className="border-t border-border text-text">
                <td className="px-4 py-2">{s.employer_name}</td>
                <td className="px-4 py-2 font-mono text-text-muted">{s.filing_count}</td>
                <td className="px-4 py-2 font-mono text-text-muted">
                  {s.min_wage != null && s.max_wage != null
                    ? s.min_wage === s.max_wage
                      ? formatCurrency(s.min_wage)
                      : `${formatCurrency(s.min_wage)} – ${formatCurrency(s.max_wage)}`
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
