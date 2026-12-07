/**
 * Sort key for statute and ordinance numbers, e.g. "NRS 484B.550.1", "NRS 205.0832",
 * "NRS 197.010/020", "LVO 11.20.040". NRS section numbers are decimals written as digit
 * strings (205.083 sorts before 205.0832, which sorts before 205.084), so the section part is
 * compared as text, while chapters and subsections compare as numbers.
 */
export type StatuteSortKey = [group: number, chapter: number, chapterLetter: string, section: string, rest: string];

const pad = (value: string, width: number) => value.padStart(width, "0");

export function statuteSortKey(code: string): StatuteSortKey {
  const text = code.trim();
  const nrs = /^NRS\s+(\d+)([A-Z]*)\.(\d+)([A-Z]*)((?:\.[0-9A-Za-z]+)*)/i.exec(text);
  if (nrs) {
    const subs = nrs[5]
      .split(".")
      .filter(Boolean)
      .map((part) => pad(part.replace(/\D/g, ""), 3) + part.replace(/\d/g, "").toUpperCase())
      .join(".");
    return [0, Number(nrs[1]), nrs[2].toUpperCase(), `${nrs[3]}|${nrs[4].toUpperCase()}`, `${subs}\u0001${text.toUpperCase()}`];
  }
  const local = /^([A-Z]+)\s+(\d+(?:\.\d+)*)/i.exec(text);
  if (local) {
    const parts = local[2].split(".").map((part) => pad(part, 4)).join(".");
    return [1, 0, local[1].toUpperCase(), parts, text.toUpperCase()];
  }
  return [2, 0, "", "", text.toUpperCase()];
}

function compareText(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Section digits compare as a decimal fraction: "083" < "0832" < "084". */
function compareSection(a: string, b: string) {
  const [aDigits, aTail = ""] = a.split("|");
  const [bDigits, bTail = ""] = b.split("|");
  return compareText(aDigits, bDigits) || compareText(aTail, bTail);
}

export function compareStatutes(a: string, b: string): number {
  const x = statuteSortKey(a);
  const y = statuteSortKey(b);
  return x[0] - y[0] || x[1] - y[1] || compareText(x[2], y[2]) || compareSection(x[3], y[3]) || compareText(x[4], y[4]);
}

export function sortByStatute<T>(items: readonly T[], getCode: (item: T) => string): T[] {
  return [...items].sort((a, b) => compareStatutes(getCode(a), getCode(b)));
}
