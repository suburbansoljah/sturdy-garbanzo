// Builds the app's NRS files from the plain-text library in nrs-library/ (one text file per Title).
// Writes mobile/public/nrs/index.json, one NRS-<chapter>.html.json file per chapter, and stamp.json.
// No internet is needed. Run by hand: node scripts/build-nrs-library.mjs
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LIBRARY_DIR = path.join(ROOT, "nrs-library");
const OUT_DIR = path.join(ROOT, "mobile", "public", "nrs");

/** The Legislature's chapter that holds the preliminary provisions is shown as "Prelim". */
const PRELIMINARY = { code: "Prelim", file: "NRS-000.html", name: "Preliminary Chapter" };

const SMALL_WORDS = new Set(["a", "an", "and", "as", "at", "by", "for", "in", "of", "on", "or", "the", "to", "with"]);

/** "UNCLAIMED PROPERTY (UNIFORM ACT)" -> "Unclaimed Property (Uniform Act)". */
export function titleCase(name) {
  const tokens = name.toLowerCase().split(/(\s+|—|-|\()/);
  let atStart = true;
  return tokens
    .map((token, position) => {
      if (token === "" ) return token;
      if (/^(\s+|—|-|\()$/.test(token)) {
        if (token !== " " && !/^\s+$/.test(token)) atStart = true;
        return token;
      }
      const startsGroup = atStart;
      atStart = false;
      if (!/[a-z]/.test(token)) return token;
      const beforeHyphen = tokens[position + 1] === "-";
      if (!startsGroup && !beforeHyphen && SMALL_WORDS.has(token)) return token;
      return token.charAt(0).toUpperCase() + token.slice(1);
    })
    .join("");
}

/** A line at the end of a section that records where the section came from, not what it says. */
function isHistory(line) {
  return line.startsWith("[") || /^\((Added to NRS|NRS A|Part|A \d|Added by)/.test(line);
}

function finishSection(chapter, section) {
  const content = section.lines.filter((line) => line.trim() !== "");
  let split = content.length;
  while (split > 0 && isHistory(content[split - 1])) split -= 1;
  const suffix = section.cite.includes(".") ? section.cite.split(".")[1] : section.cite;
  chapter.sections.push({
    id: `NRS${chapter.codeForId}Sec${suffix}`,
    cite: section.cite,
    heading: section.heading,
    text: content.slice(0, split).join("\n\n"),
    history: content.slice(split).join(" "),
  });
}

/** Turns one title's text file into { title, chapters }. Exported so other scripts can reuse it. */
export function parseTitleText(text) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const first = (lines[0] ?? "").trim();
  const titleMatch = /^Title\s+([0-9]+[A-Z]?):\s*(.+)$/.exec(first);
  const title = titleMatch
    ? { number: titleMatch[1], name: titleMatch[2].trim() }
    : { number: null, name: first };
  const chapters = [];
  let chapter = null;
  let section = null;
  const closeSection = () => {
    if (chapter && section) finishSection(chapter, section);
    section = null;
  };

  for (const raw of lines.slice(1)) {
    const chapterMatch = /^CHAPTER\s+([0-9A-Z]+):\s*(.+)$/.exec(raw);
    if (chapterMatch) {
      closeSection();
      const code = chapterMatch[1];
      const preliminary = code === "0";
      chapter = {
        code: preliminary ? PRELIMINARY.code : code,
        codeForId: preliminary ? "0" : code,
        file: preliminary ? PRELIMINARY.file : `NRS-${code}.html`,
        name: chapterMatch[2].trim(),
        sections: [],
      };
      chapters.push(chapter);
      continue;
    }
    const sectionMatch = /^§\s*(\S+?)\.(?:\s+(.*))?$/.exec(raw);
    if (sectionMatch && chapter) {
      closeSection();
      section = { cite: sectionMatch[1], heading: (sectionMatch[2] ?? "").trim(), lines: [] };
      continue;
    }
    if (!section) continue;
    if (raw.startsWith("  ") && raw.trim() !== "") continue; // chapter sub-headings such as "GENERAL PROVISIONS"
    section.lines.push(raw.trimEnd());
  }
  closeSection();
  return { title, chapters };
}

export function titleHeading(title) {
  return title.number ? `TITLE ${title.number} — ${title.name.toUpperCase()}` : title.name;
}

async function main() {
  const names = (await readdir(LIBRARY_DIR)).filter((name) => /^nrs-.*\.txt$/.test(name));
  if (names.length === 0) throw new Error(`No NRS text files found in ${LIBRARY_DIR}`);
  const rank = (name) => (name === "nrs-preliminary.txt" ? -1 : Number(/title-(\d+)/.exec(name)?.[1] ?? 9999));
  names.sort((a, b) => rank(a) - rank(b));

  await rm(OUT_DIR, { recursive: true, force: true });
  await mkdir(OUT_DIR, { recursive: true });

  const hash = createHash("sha256");
  const index = [];
  let chapterCount = 0;
  let sectionCount = 0;

  for (const name of names) {
    const text = await readFile(path.join(LIBRARY_DIR, name), "utf8");
    hash.update(name).update(text);
    const parsed = parseTitleText(text);
    const links = [];
    for (const chapter of parsed.chapters) {
      const doc = {
        file: chapter.file,
        heading: `CHAPTER ${chapter.code === PRELIMINARY.code ? "0" : chapter.code} - ${chapter.name}`,
        revised: null,
        sections: chapter.sections,
      };
      await writeFile(path.join(OUT_DIR, `${chapter.file}.json`), JSON.stringify(doc));
      links.push({
        file: chapter.file,
        code: chapter.code,
        name: chapter.code === PRELIMINARY.code ? PRELIMINARY.name : titleCase(chapter.name),
      });
      chapterCount += 1;
      sectionCount += chapter.sections.length;
    }
    index.push({ title: parsed.title.number ? titleHeading(parsed.title) : "Preliminary", chapters: links });
  }

  await writeFile(path.join(OUT_DIR, "index.json"), JSON.stringify(index));
  await writeFile(
    path.join(OUT_DIR, "stamp.json"),
    JSON.stringify({ generatedAt: hash.digest("hex").slice(0, 12), chapters: chapterCount, sections: sectionCount }),
  );
  console.log(`NRS library: ${index.length} titles, ${chapterCount} chapters, ${sectionCount} sections.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
