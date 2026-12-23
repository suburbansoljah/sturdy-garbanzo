export type OffenseBrief = {
  cite: string;
  heading: string;
  level: string;
  elements: string[];
  file: string;
  chapter: string;
};

const SKIP_HEADING =
  /^(penalt(y|ies)|punishment|applicability|short title|legislative declaration|severability|construction|costs|fees|notice|reporting requirements?)\b/i;

export function summarizeOffense(
  section: { cite: string; heading: string; text: string },
  file: string,
  chapter = "",
): OffenseBrief | null {
  const heading = section.heading.replace(/\s+/g, " ").trim();
  const text = section.text.replace(/\s+/g, " ").trim();
  if (text.length < 40 || heading.length === 0) return null;
  if (SKIP_HEADING.test(heading)) return null;
  if (!/\b(is guilty of|shall be punished|is unlawful|unlawful for any person)\b/i.test(text)) return null;

  const elements = conductElements(section.text);
  if (elements.length === 0) return null;
  return {
    cite: section.cite,
    heading,
    level: penaltyLevel(text),
    elements,
    file,
    chapter,
  };
}

/**
 * A brief for a statute that is used on a Common card, even when its wording does not say
 * "guilty" or "unlawful" (many traffic and registration rules do not).
 */
export function summarizeCitedSection(
  section: { cite: string; heading: string; text: string },
  file: string,
  chapter = "",
  cardLevel = "",
): OffenseBrief | null {
  const regular = summarizeOffense(section, file, chapter);
  if (regular) return regular;
  const heading = section.heading.replace(/\s+/g, " ").trim();
  const text = section.text.replace(/\s+/g, " ").trim();
  if (heading.length === 0 || text.length === 0) return null;
  let elements = conductElements(section.text);
  if (elements.length === 0) elements = [section.text.trim()];
  const level = penaltyLevel(text);
  return {
    cite: section.cite,
    heading,
    level: level === "Offense" && cardLevel ? cardLevel : level,
    elements,
    file,
    chapter,
  };
}

function penaltyLevel(text: string) {
  const labels: string[] = [];
  for (const match of text.matchAll(/category\s+([a-e])\s+felony/gi)) {
    const label = `Cat ${match[1].toUpperCase()} felony`;
    if (!labels.includes(label)) labels.push(label);
  }
  if (/gross misdemeanor/i.test(text)) labels.push("Gross misdemeanor");
  if (/\bmisdemeanor\b/i.test(text.replace(/gross misdemeanor/gi, ""))) labels.push("Misdemeanor");
  if (labels.length === 0 && /felony/i.test(text)) labels.push("Felony");
  if (labels.length === 0 && /unlawful/i.test(text)) labels.push("Unlawful");
  if (labels.length === 0) labels.push("Offense");
  return labels.slice(0, 4).join(" · ");
}

/**
 * Every operative subsection of the section, in full. Nothing is clipped or capped; only
 * subsections that are purely a penalty or probation rule are left out. Lettered and numbered
 * paragraphs stay on their own lines inside the subsection.
 */
function conductElements(rawText: string) {
  const paragraphs = rawText
    .split(/\n\s*\n/)
    .map((part) => part.replace(/[ \t\u2002\u00a0]+/g, " ").replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean);
  const pieces: string[] = [];
  for (const paragraph of paragraphs) {
    if (/^\d{1,2}\.\s/.test(paragraph) || pieces.length === 0) {
      pieces.push(paragraph.replace(/^\d{1,2}\.\s*/, ""));
    } else {
      pieces[pieces.length - 1] += `\n${paragraph.replace(/^Ê\s*/, "")}`;
    }
  }
  const elements: string[] = [];
  for (const piece of pieces) {
    const flat = piece.replace(/\s+/g, " ");
    if (flat.length < 25) continue;
    if (/^(a|any|every) person convicted\b/i.test(flat)) continue;
    if (/may be released on probation/i.test(flat)) continue;
    if (isPenaltyOnly(flat)) continue;
    if (/\bshall be punished\b/i.test(flat) && !/\bmeans\b/i.test(flat) && !/\b(person who|who |unlawful|shall not)\b/i.test(flat)) continue;
    if (!elements.includes(piece)) elements.push(piece);
  }
  return elements;
}

function isPenaltyOnly(text: string) {
  if (!/punished|guilty of|imprisonment|fine of|category\s+[a-e]/i.test(text)) return false;
  const conduct = text
    .replace(/category\s+[a-e]\s+felony/gi, "")
    .replace(/gross misdemeanors?/gi, "")
    .replace(/\b(?:misdemeanor|felony)s?\b/gi, "")
    .replace(/shall be punished[^.]+\./gi, "")
    .replace(/\bis guilty of[^.]+\./gi, "")
    .replace(/[^a-z]/gi, "");
  return conduct.length < 48;
}
