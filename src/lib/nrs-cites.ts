/**
 * The NRS section numbers a charge code refers to.
 * "NRS 197.010/020" -> ["197.010", "197.020"]; "NRS 179C.110 / 179C.220" -> both;
 * "NRS 482.545.1 (BC 0103 / 0104)" -> ["482.545"] (anything in parentheses is a booking code, not a section).
 */
export function citesOf(code: string): string[] {
  const text = code.trim();
  const head = /^NRS\s+(\d+[A-Z]?)\.(\d+)/i.exec(text);
  if (!head) return [];
  const chapter = head[1].toUpperCase();
  const cites = [`${chapter}.${head[2]}`];
  const rest = text.slice(head[0].length).split("(")[0];
  for (const extra of rest.matchAll(/\/\s*(?:(\d+[A-Za-z]?)\.)?(\d+)/g)) {
    const cite = `${(extra[1] ?? chapter).toUpperCase()}.${extra[2]}`;
    if (!cites.includes(cite)) cites.push(cite);
  }
  return cites;
}

/** The NRS chapter a charge code belongs to ("484B"), or null for local ordinances and other codes. */
export function chapterOf(code: string): string | null {
  const first = citesOf(code)[0];
  return first ? first.split(".")[0] : null;
}
