import { useEffect, useMemo, useState } from "react";
import localMatches from "@/data/local-matches.json";
import { getNrsChapter } from "@/lib/nrs-api";
import type { NrsChapterDoc, NrsSection } from "@/lib/nrs-parse";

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
  const head = /^NRS\s+(\d+[A-Z]?)\.(\d+)/i.exec(code.trim());
  if (!head) return [];
  const chapter = head[1].toUpperCase();
  const cites = [`${chapter}.${head[2]}`];
  const rest = code.trim().slice(head[0].length);
  for (const extra of rest.matchAll(/\/\s*(?:(\d+[A-Za-z]?)\.)?(\d+)/g)) {
    const cite = `${(extra[1] ?? chapter).toUpperCase()}.${extra[2]}`;
    if (!cites.includes(cite)) cites.push(cite);
  }
  return cites;
}

function chapterFileFor(cite: string) {
  const chapter = /^(\d+[A-Z]?)\./.exec(cite)?.[1];
  return chapter ? `NRS-${chapter}.html` : null;
}

/** Every section in the chapter with this number (a few numbers appear twice, for example for effective dates). */
function sectionsFor(doc: NrsChapterDoc, cite: string): NrsSection[] {
  return doc.sections.filter((section) => section.cite.toUpperCase() === cite);
}

/** The statute's own text from the NRS library that ships with the app. */
export function StatuteText({ code }: { code: string }) {
  const cites = useMemo(() => citesOf(code), [code]);
  const [found, setFound] = useState<NrsSection[] | null>(null);

  useEffect(() => {
    if (cites.length === 0) return;
    let cancel = false;
    setFound(null);
    void Promise.all(
      cites.map(async (cite) => {
        const file = chapterFileFor(cite);
        if (!file) return [];
        try {
          return sectionsFor(await getNrsChapter(file), cite);
        } catch {
          return [];
        }
      }),
    ).then((groups) => {
      if (!cancel) setFound(groups.flat());
    });
    return () => {
      cancel = true;
    };
  }, [cites]);

  if (cites.length === 0) return null;
  return (
    <div className="mt-3 border-t border-dashed border-border pt-3">
      <p className="text-xs font-semibold tracking-wide text-accent">Statute text (NRS)</p>
      {found === null ? <p className="mt-2 text-sm text-muted">Loading the statute text…</p> : null}
      {found !== null && found.length === 0 ? (
        <p className="mt-2 text-sm text-muted">This section was not found in the saved NRS.</p>
      ) : null}
      {found?.map((section, index) => (
        <div key={`${section.id}-${index}`} className="mt-2">
          <p className="font-mono text-xs font-semibold text-muted">
            NRS {section.cite} {section.heading}
          </p>
          <p className="mt-1 text-sm leading-relaxed whitespace-pre-wrap">{section.text || "No operative text in this section."}</p>
          {section.history ? <p className="mt-1 text-xs leading-relaxed text-muted">{section.history}</p> : null}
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
