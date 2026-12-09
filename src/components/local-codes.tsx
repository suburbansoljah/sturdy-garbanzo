import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";

type CodeRow = [cite: string, heading: string, text: string];

const CITIES = [
  {
    id: "las-vegas",
    label: "Las Vegas",
    saved: "Jun 29, 2026",
    load: () => import("@/data/local/las-vegas.json"),
  },  
  {
    id: "clark",
    label: "Clark County",
    saved: "Aug 25, 2026",
    load: () => import("@/data/local/clark-county.json"),
  },
  {
    id: "north-las-vegas",
    label: "N. Las Vegas",
    saved: "Sep 25, 2026",
    load: () => import("@/data/local/north-las-vegas.json"),
  },
  {
    id: "henderson",
    label: "Henderson",
    saved: "Sep 15, 2026",
    load: () => import("@/data/local/henderson.json"),
  },
] as const;

type CityId = (typeof CITIES)[number]["id"];

export function LocalCodes() {
  const [city, setCity] = useState<CityId>("las-vegas");
  const [rows, setRows] = useState<CodeRow[] | null>(null);
  const [query, setQuery] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    setRows(null);
    setOpenKey(null);
    const selected = CITIES.find((item) => item.id === city);
    if (!selected) return;
    selected.load().then((mod) => {
      if (!cancel) setRows(mod.default as CodeRow[]);
    });
    return () => {
      cancel = true;
    };
  }, [city]);

  const needle = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!rows || needle.length < 2) return [];
    const found: { key: string; row: CodeRow }[] = [];
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      const blob = `${row[0]} ${row[1]} ${row[2]}`.toLowerCase();
      if (!blob.includes(needle)) continue;
      found.push({ key: `${index}-${row[0]}`, row });
      if (found.length >= 40) break;
    }
    return found;
  }, [rows, needle]);

  const selectedCity = CITIES.find((item) => item.id === city);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 space-y-3 border-b border-border px-4 py-3">
        <div className="flex gap-2 overflow-x-auto no-scrollbar">
          {CITIES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setCity(item.id)}
              className={`min-h-11 shrink-0 rounded-lg border px-3 text-sm font-semibold ${
                city === item.id ? "border-accent bg-accent text-accent-fg" : "border-border bg-bg text-muted"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <p className="text-sm text-muted">
          {selectedCity?.label} municipal code saved {selectedCity?.saved}.{" "}
          {rows ? `${rows.length.toLocaleString()} sections on this device.` : "Loading the saved code…"}
        </p>
        <label className="flex min-h-11 items-center gap-2 rounded-lg border border-border bg-bg px-3">
          <Search aria-hidden="true" size={16} className="shrink-0 text-muted" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Section or words, at least 2 characters"
            className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none"
          />
          {query ? (
            <button type="button" aria-label="Clear search" onClick={() => setQuery("")} className="text-muted">
              <X size={16} />
            </button>
          ) : null}
        </label>

      </div>

      <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
        {needle.length < 2 ? (
          <p className="py-8 text-center text-sm text-muted">
            CIty and County Ordinance COdes. Search a section number or a few words. The full code stays on this device.
          </p>
        ) : matches.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">No matching sections in this saved code.</p>
        ) : (
          <ul className="space-y-2">
            {matches.map(({ key, row }) => {
              const expanded = openKey === key;
              return (
                <li key={key} className="rounded-xl border border-border bg-surface">
                  <button
                    type="button"
                    onClick={() => setOpenKey(expanded ? null : key)}
                    className="flex w-full items-start gap-2 px-3 py-3 text-left"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-mono text-sm font-semibold text-accent">{row[0]}</span>
                      <span className="mt-1 block text-sm">{row[1]}</span>
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      size={18}
                      className={`mt-0.5 shrink-0 text-muted ${expanded ? "rotate-180" : ""}`}
                    />
                  </button>
                  {expanded ? <p className="px-3 pb-3 text-sm leading-relaxed text-muted">{row[2]}</p> : null}
                </li>
              );
            })}
            {matches.length === 40 ? (
              <li className="px-1 text-center text-xs text-muted">Showing the first 40 matches. Narrow the search.</li>
            ) : null}
          </ul>
        )}
      </div>
    </div>
  );
}
