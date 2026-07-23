"use client";

import states from "@/data/states.json";

interface StateFilterProps {
  value: string | null;
  onChange: (fips: string | null) => void;
}

export function StateFilter({ value, onChange }: StateFilterProps) {
  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-text" htmlFor="state-filter">
        State
      </label>
      <div className="flex gap-2">
        <select
          id="state-filter"
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value || null)}
          className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-text"
        >
          <option value="">All states</option>
          {states.map((s) => (
            <option key={s.fips} value={s.fips}>
              {s.name}
            </option>
          ))}
        </select>
        {value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="Clear state filter"
            className="shrink-0 rounded-md border border-border px-3 text-sm text-text-muted hover:text-text"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}
