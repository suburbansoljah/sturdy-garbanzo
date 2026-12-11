import offenses from "@/data/offenses.json";
import localMatches from "@/data/local-matches.json";
import type { OffenseBrief } from "@/lib/offense-elements";

const briefByCite = new Map((offenses as OffenseBrief[]).map((offense) => [offense.cite, offense]));

type Match = { n: string; h: string; t: "x" | "c" | "p" };
const matchTable = localMatches as Record<string, Partial<Record<string, Match[]>>>;

const JURISDICTIONS = [
  { id: "las-vegas", label: "Las Vegas" },
  { id: "north-las-vegas", label: "North Las Vegas" },
  { id: "henderson", label: "Henderson" },
  { id: "clark", label: "Clark County" },
] as const;

/** "NRS 197.010/020" -> ["197.010", "197.020"]; "NRS 482.545.1 (BC 0103)" -> ["482.545"]. */
export function citesOf(code: string): string[] {
  const match = /^NRS\s+(\d+[A-Z]?)\.(\d+[A-Z]?)((?:\/\d+[A-Z]?)*)/i.exec(code.trim());
  if (!match) return [];
  const cites = [`${match[1]}.${match[2]}`.toUpperCase()];
  for (const extra of match[3].matchAll(/\/(\d+[A-Z]?)/gi)) cites.push(`${match[1]}.${extra[1]}`.toUpperCase());
  return cites;
}

/** Every operative subsection of the NRS section, in full, taken from the saved statute text. */
export function StatuteElements({ code }: { code: string }) {
  const found = citesOf(code)
    .map((cite) => briefByCite.get(cite))
    .filter((brief): brief is OffenseBrief => Boolean(brief));
  if (found.length === 0) return null;
  return (
    <div className="mt-3 border-t border-dashed border-border pt-3">
      <p className="text-xs font-semibold tracking-wide text-accent">Statute elements (full NRS text)</p>
      {found.map((brief) => (
        <div key={brief.cite}>
          {found.length > 1 ? <p className="mt-2 font-mono text-xs text-muted">NRS {brief.cite}</p> : null}
          <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm leading-relaxed whitespace-pre-line marker:text-accent">
            {brief.elements.map((element, index) => (
              <li key={index}>{element}</li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}

const TAG: Record<Match["t"], string> = {
  x: "Cross-code",
  c: "Cites this NRS section",
  p: "Possible match",
};

/** Matching city and county ordinance numbers for one saved entry or built-in statute. */
export function OrdinanceMatches({ matchKey }: { matchKey: string }) {
  const matches = matchTable[matchKey] ?? {};
  return (
    <div className="mt-3 border-t border-dashed border-border pt-3">
      <p className="text-xs font-semibold tracking-wide text-accent">City and county ordinances</p>
      <dl className="mt-2 space-y-2 text-sm">
        {JURISDICTIONS.map(({ id, label }) => {
          const items = matches[id] ?? [];
          return (
            <div key={id}>
              <dt className="font-semibold">{label}</dt>
              {items.length === 0 ? (
                <dd className="text-muted">No matching ordinance found</dd>
              ) : (
                items.map((item) => (
                  <dd key={item.n} className="leading-snug">
                    <span className="font-mono font-semibold text-accent">{item.n}</span>{" "}
                    <span className="text-muted">{item.h}</span>
                    {item.t === "p" ? <span className="ml-1 text-xs text-muted italic">({TAG.p})</span> : null}
                    {item.t === "c" ? <span className="ml-1 text-xs text-muted italic">({TAG.c})</span> : null}
                  </dd>
                ))
              )}
            </div>
          );
        })}
      </dl>
      <p className="mt-2 text-xs leading-relaxed text-muted">
        Numbers without a note are cross-codes from your library. “Possible match” entries are suggested from the wording
        of the ordinance; check them on the Ordinances page (in the menu) before you cite them.
      </p>
    </div>
  );
}
