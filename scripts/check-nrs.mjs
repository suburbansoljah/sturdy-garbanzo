// Compares the NRS text library (nrs-library/) with the Legislature's site, chapter by chapter.
//   node --experimental-strip-types scripts/check-nrs.mjs                 the crime-related chapters (quick)
//   node --experimental-strip-types scripts/check-nrs.mjs --all           every chapter (slow)
//   node --experimental-strip-types scripts/check-nrs.mjs --chapters=200,484B
// It only reports; to update the NRS, replace the text files in nrs-library/ and publish again.
import { appendFile, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseNrsChapter, parseNrsIndex } from "../src/lib/nrs-parse.ts";
import { parseTitleText } from "./build-nrs-library.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BASE = "https://www.leg.state.nv.us/nrs/";
const TRIES = 3;
const WORKERS = 4;
const CRIME_CHAPTERS = [
  "193", "194", "195", "196", "197", "198", "199", "200", "201", "202", "203", "204", "205", "205A", "206", "207",
  "372A", "453", "476", "484C", "678A", "678B", "678C", "678D",
];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Spacing, quote style, dashes, and the Legislature page's stray "Ê" markers do not count as differences. */
export function normalize(text) {
  return text
    .replace(/Ê/g, " ")
    .replace(/[\u00a0\u2002\u2009]/g, " ")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeNrsBytes(bytes) {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 900));
  const charset = head.match(/charset\s*=\s*["']?\s*([a-z0-9._-]+)/i)?.[1]?.toLowerCase() ?? "";
  if (/1252|latin1|iso-8859-1/.test(charset)) return new TextDecoder("windows-1252").decode(bytes);
  const utf8 = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  return utf8.includes("\uFFFD") ? new TextDecoder("windows-1252").decode(bytes) : utf8;
}

async function readHtml(url) {
  let lastError;
  for (let attempt = 1; attempt <= TRIES; attempt += 1) {
    try {
      const response = await fetch(url, { headers: { Accept: "text/html" }, signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw new Error(`${url} returned ${response.status}`);
      return decodeNrsBytes(new Uint8Array(await response.arrayBuffer()));
    } catch (error) {
      lastError = error;
      await wait(1500 * attempt);
    }
  }
  throw lastError;
}

/** Section number -> the section's text; a number used twice (for example by effective dates) is joined. */
function textByCite(sections) {
  const map = new Map();
  for (const section of sections) {
    const key = section.cite.toUpperCase();
    map.set(key, `${map.get(key) ?? ""} ${normalize(section.text)}`.trim());
  }
  return map;
}

/** What differs between the library's chapter and the live one. */
export function compareChapter(library, live) {
  const before = textByCite(library.sections);
  const after = textByCite(live.sections);
  const added = [...after.keys()].filter((cite) => !before.has(cite));
  const removed = [...before.keys()].filter((cite) => !after.has(cite));
  const changed = [...after.keys()].filter((cite) => before.has(cite) && before.get(cite) !== after.get(cite));
  return { added, removed, changed, identical: added.length === 0 && removed.length === 0 && changed.length === 0 };
}

export function compareChapterLists(libraryCodes, liveCodes) {
  const have = new Set(libraryCodes);
  const live = new Set(liveCodes);
  return {
    newOnSite: [...live].filter((code) => !have.has(code)),
    notOnSite: [...have].filter((code) => !live.has(code)),
  };
}

async function loadLibrary() {
  const dir = path.join(ROOT, "nrs-library");
  const chapters = new Map();
  for (const name of (await readdir(dir)).filter((file) => /^nrs-.*\.txt$/.test(file))) {
    for (const chapter of parseTitleText(await readFile(path.join(dir, name), "utf8")).chapters) {
      chapters.set(chapter.code, chapter);
    }
  }
  return chapters;
}

async function main() {
  const args = process.argv.slice(2);
  const library = await loadLibrary();
  const listed = args.find((arg) => arg.startsWith("--chapters="))?.slice("--chapters=".length);
  const wanted = args.includes("--all")
    ? [...library.keys()].filter((code) => code !== "Prelim")
    : listed
      ? listed.split(",").map((code) => code.trim().toUpperCase()).filter(Boolean)
      : CRIME_CHAPTERS;

  const lines = [`# NRS check ${new Date().toISOString().slice(0, 10)}`, ""];
  let problems = 0;

  try {
    const liveIndex = parseNrsIndex(await readHtml(BASE));
    const liveCodes = liveIndex.flatMap((title) => title.chapters.map((chapter) => chapter.code));
    const diff = compareChapterLists([...library.keys()].filter((code) => code !== "Prelim"), liveCodes.filter((code) => code !== "Prelim"));
    lines.push("## Chapter list", `Library: ${library.size - 1} chapters. Legislature's site: ${liveCodes.length}.`);
    if (diff.newOnSite.length) lines.push(`- New on the Legislature's site: ${diff.newOnSite.join(", ")}`);
    if (diff.notOnSite.length) lines.push(`- In the library but not listed on the site: ${diff.notOnSite.join(", ")}`);
    if (!diff.newOnSite.length && !diff.notOnSite.length) lines.push("- The chapter list is the same.");
    problems += diff.newOnSite.length + diff.notOnSite.length;
  } catch (error) {
    lines.push(`Could not read the chapter list: ${error instanceof Error ? error.message : error}`);
    problems += 1;
  }

  lines.push("", `## Chapters checked (${wanted.length})`);
  let same = 0;
  let cursor = 0;
  const findings = [];
  async function worker() {
    while (cursor < wanted.length) {
      const code = wanted[cursor];
      cursor += 1;
      const ours = library.get(code);
      if (!ours) {
        findings.push(`- ${code}: not in the library`);
        problems += 1;
        continue;
      }
      try {
        const live = parseNrsChapter(ours.file, await readHtml(`${BASE}${ours.file}`));
        const result = compareChapter(ours, live);
        if (result.identical) {
          same += 1;
          continue;
        }
        problems += 1;
        const parts = [];
        const list = (label, items) => items.length && parts.push(`${items.length} ${label}: ${items.slice(0, 8).join(", ")}${items.length > 8 ? "…" : ""}`);
        list("new on the site", result.added);
        list("missing from the site", result.removed);
        list("changed", result.changed);
        findings.push(`- **Chapter ${code}** — ${parts.join("; ")}`);
      } catch (error) {
        problems += 1;
        findings.push(`- ${code}: could not check (${error instanceof Error ? error.message : error})`);
      }
    }
  }
  await Promise.all(Array.from({ length: WORKERS }, worker));
  lines.push(...findings.sort(), "", `${same} of ${wanted.length} checked chapters are identical to the Legislature's site.`);

  const report = lines.join("\n") + "\n";
  await writeFile(path.join(ROOT, "nrs-check-report.md"), report);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
  console.log(report);
  console.log(problems === 0 ? "Everything checked matches the Legislature's site." : `${problems} difference(s) found.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
