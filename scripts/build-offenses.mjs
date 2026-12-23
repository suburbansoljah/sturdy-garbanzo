// Builds mobile/public/nrs/offenses.json (the Crime Elements page) from the NRS text library.
// Included: every offense in the crime-related chapters, plus every statute used on a Common card.
// Run by `npm run build:mobile`, after build-nrs-library.mjs. By hand: npm run build:nrs
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseTitleText, titleCase } from "./build-nrs-library.mjs";
import { citesOf } from "../src/lib/nrs-cites.ts";
import { summarizeCitedSection, summarizeOffense } from "../src/lib/offense-elements.ts";
import { compareStatutes } from "../src/lib/statute-order.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT_DIR = path.join(ROOT, "mobile", "public", "nrs");

/** Chapters scanned for offenses: crimes, drugs, DUI, explosives, and cannabis. */
const CRIME_CHAPTERS = new Set([
  "193", "194", "195", "196", "197", "198", "199", "200", "201", "202", "203", "204", "205", "205A", "206", "207",
  "372A", "453", "476", "484C", "678A", "678B", "678C", "678D",
]);

const library = JSON.parse(await readFile(path.join(ROOT, "src", "data", "field-library.json"), "utf8"));
const { statutes } = await import("../src/data/reference.ts");

// Every NRS section used by a card, with the level the card gives it.
const cited = new Map();
for (const entry of [...library, ...statutes]) {
  for (const cite of citesOf(entry.code)) if (!cited.has(cite)) cited.set(cite, entry.level ?? "");
}

const found = new Map();
const sectionsByCite = new Map();
const names = (await readdir(path.join(ROOT, "nrs-library"))).filter((name) => /^nrs-.*\.txt$/.test(name));
for (const name of names) {
  const parsed = parseTitleText(await readFile(path.join(ROOT, "nrs-library", name), "utf8"));
  for (const chapter of parsed.chapters) {
    const label = `${chapter.code} ${titleCase(chapter.name)}`;
    for (const section of chapter.sections) {
      if (CRIME_CHAPTERS.has(chapter.code)) {
        const brief = summarizeOffense(section, chapter.file, label);
        if (brief && !found.has(brief.cite)) found.set(brief.cite, brief);
      }
      if (cited.has(section.cite.toUpperCase()) && !sectionsByCite.has(section.cite.toUpperCase()) && section.text.trim() !== "") {
        sectionsByCite.set(section.cite.toUpperCase(), { section, file: chapter.file, label });
      }
    }
  }
}

let addedForCards = 0;
const notFound = [];
for (const [cite, level] of cited) {
  if (found.has(cite)) continue;
  const hit = sectionsByCite.get(cite);
  const brief = hit ? summarizeCitedSection(hit.section, hit.file, hit.label, level) : null;
  if (brief) {
    found.set(cite, brief);
    addedForCards += 1;
  } else {
    notFound.push(cite);
  }
}

const offenses = [...found.values()].sort((a, b) => compareStatutes(`NRS ${a.cite}`, `NRS ${b.cite}`));
await mkdir(OUT_DIR, { recursive: true });
await writeFile(path.join(OUT_DIR, "offenses.json"), JSON.stringify(offenses));
console.log(`Crime Elements: ${offenses.length} statutes (${addedForCards} added because a card uses them).`);
if (notFound.length) console.log(`Cited by a card but not in the saved NRS: ${notFound.join(", ")}`);
