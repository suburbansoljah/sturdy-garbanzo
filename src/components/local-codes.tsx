import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import codesSheet from "@/assets/charge-sheets/nrs-charge-codes.jpg";
import alcoholSheet from "@/assets/charge-sheets/nrs-accident-alcohol-equip.jpg";

type CodeRow = [cite: string, heading: string, text: string];

const CITIES = [
  {
    id: "henderson",
    label: "Henderson",
    saved: "Sep 15, 2026",
    load: () => import("@/data/local/henderson.json"),
  },
  {
    id: "las-vegas",
    label: "Las Vegas",
    saved: "Jun 29, 2026",
    load: () => import("@/data/local/las-vegas.json"),
  },
  {
    id: "north-las-vegas",
    label: "N. Las Vegas",
    saved: "Sep 25, 2026",
    load: () => import("@/data/local/north-las-vegas.json"),
  },
  {
    id: "clark",
    label: "Clark County",
    saved: "Aug 25, 2026",
    load: () => import("@/data/local/clark-county.json"),
  },
] as const;

type CityId = (typeof CITIES)[number]["id"] | "sheets";

export function LocalCodes() {
  const [city, setCity] = useState<CityId>("henderson");
  const [rows, setRows] = useState<CodeRow[] | null>(null);
  const [query, setQuery] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => {
    if (city === "sheets") return;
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
          <button
            type="button"
            onClick={() => setCity("sheets")}
            className={`min-h-11 shrink-0 rounded-lg border px-3 text-sm font-semibold ${
              city === "sheets" ? "border-accent bg-accent text-accent-fg" : "border-border bg-bg text-muted"
            }`}
          >
            Charge sheets
          </button>
        </div>
        {city === "sheets" ? (
          <p className="text-sm text-muted">
            Your scanned NRS charge sheets, kept as photos so the NOC and booking numbers are not retyped.
          </p>
        ) : (
          <>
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
          </>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
        {city === "sheets" ? (
          <div className="space-y-4">
            <figure>
              <figcaption className="mb-2 text-sm font-semibold">NRS codes</figcaption>
              <img src={codesSheet} alt="NRS charge code sheet" className="w-full rounded-lg border border-border" />
            </figure>
            <figure>
              <figcaption className="mb-2 text-sm font-semibold">Accident, alcohol, driver, and equipment</figcaption>
              <img
                src={alcoholSheet}
                alt="NRS accident, alcohol, driver, and equipment charge sheet"
                className="w-full rounded-lg border border-border"
              />
            </figure>
          </div>
        ) : needle.length < 2 ? (
          <p className="py-8 text-center text-sm text-muted">
            Search a section number or a few words. The full code stays on this device.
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
