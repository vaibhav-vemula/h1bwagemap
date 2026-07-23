"use client";

import { useMemo, useState } from "react";
import socCodes from "@/data/soc-codes.json";

interface SocEntry {
  soc_code: string;
  title: string;
}

interface OccupationSearchProps {
  value: string | null;
  onChange: (socCode: string, title: string) => void;
}

export function OccupationSearch({ value, onChange }: OccupationSearchProps) {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);

  const selected = useMemo(
    () => (socCodes as SocEntry[]).find((s) => s.soc_code === value) ?? null,
    [value],
  );

  const results = useMemo(() => {
    if (query.trim().length < 2) return [];
    const q = query.trim().toLowerCase();
    return (socCodes as SocEntry[])
      .filter((s) => s.title.toLowerCase().includes(q) || s.soc_code.includes(q))
      .slice(0, 20);
  }, [query]);

  return (
    <div className="relative">
      <label className="mb-1 block text-sm font-medium text-text">Occupation</label>
      <input
        type="text"
        value={isOpen ? query : (selected?.title ?? query)}
        onFocus={() => setIsOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setIsOpen(true);
        }}
        onBlur={() => setTimeout(() => setIsOpen(false), 150)}
        placeholder="Search by title or SOC code (e.g. Software Developers)"
        className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-text placeholder:text-text-faint"
      />
      {isOpen && results.length > 0 && (
        <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-md border border-border-strong bg-surface-raised shadow-xl">
          {results.map((r) => (
            <li key={r.soc_code}>
              <button
                type="button"
                className="block w-full px-3 py-2 text-left text-sm text-text hover:bg-white/5"
                onMouseDown={() => {
                  onChange(r.soc_code, r.title);
                  setQuery("");
                  setIsOpen(false);
                }}
              >
                <span className="font-medium">{r.title}</span>{" "}
                <span className="font-mono text-xs text-text-muted">({r.soc_code})</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {isOpen && query.trim().length >= 2 && results.length === 0 && (
        <div className="absolute z-10 mt-1 w-full rounded-md border border-border-strong bg-surface-raised px-3 py-2 text-sm text-text-muted shadow-xl">
          No matching occupation
        </div>
      )}
    </div>
  );
}
