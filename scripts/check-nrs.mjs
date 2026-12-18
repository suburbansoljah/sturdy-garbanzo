// Compares the NRS chapters saved in the app (src/data/nrs-pack.json) with the Legislature's site.
//   node --experimental-strip-types scripts/check-nrs.mjs            report only
//   node --experimental-strip-types scripts/check-nrs.mjs --update   also rewrite nrs-pack.json with the live text
// Then run `npm run build:offenses` to rebuild the Crime Elements from the refreshed text.
import { readFile, writeFile, appendFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { parseNrsChapter, parseNrsIndex } from "../src/lib/nrs-parse.ts";

const BASE = "https://www.leg.state.nv.us/nrs/";
const PACK_URL = new URL("../src/data/nrs-pack.json", import.meta.url);
const TRIES = 3;
const flat = (text) => text.replace(/\s+/g, " ").trim();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

/** What changed between the saved chapter and the live one. */
export function compareChapter(saved, live) {
  const before = new Map(saved.sections.map((section) => [section.cite, flat(section.text)]));
  const after = new Map(live.sections.map((section) => [section.cite, flat(section.text)]));
  const added = [...after.keys()].filter((cite) => !before.has(cite));
  const removed = [...before.keys()].filter((cite) => !after.has(cite));
  const changed = [...after.keys()].filter((cite) => before.has(cite) && before.get(cite) !== after.get(cite));
  return {
    sameStamp: saved.revised === live.revised,
    added,
    removed,
    changed,
    identical: added.length === 0 && removed.length === 0 && changed.length === 0,
  };
}

export function compareIndex(savedIndex, liveIndex) {
  const savedFiles = new Map(savedIndex.flatMap((title) => title.chapters).map((chapter) => [chapter.file, chapter]));
  const liveFiles = new Map(liveIndex.flatMap((title) => title.chapters).map((chapter) => [chapter.file, chapter]));
  return {
    newChapters: [...liveFiles.values()].filter((chapter) => !savedFiles.has(chapter.file)),
    goneChapters: [...savedFiles.values()].filter((chapter) => !liveFiles.has(chapter.file)),
    renamed: [...liveFiles.values()].filter((chapter) => savedFiles.has(chapter.file) && savedFiles.get(chapter.file).name !== chapter.name),
  };
}

async function main() {
  const update = process.argv.includes("--update");
  const pack = JSON.parse(await readFile(PACK_URL, "utf8"));
  const lines = [`# NRS check ${new Date().toISOString().slice(0, 10)}`, ""];
  let problems = 0;

  try {
    const liveIndex = parseNrsIndex(await readHtml(BASE));
    const diff = compareIndex(pack.index, liveIndex);
    lines.push("## Chapter list", `Saved: ${pack.index.flatMap((t) => t.chapters).length} chapters. Live: ${liveIndex.flatMap((t) => t.chapters).length}.`);
    for (const [label, list] of [["New on the Legislature's site", diff.newChapters], ["No longer listed", diff.goneChapters], ["Renamed", diff.renamed]]) {
      if (list.length) {
        problems += list.length;
        lines.push(`- ${label}: ${list.map((c) => `${c.code} ${c.name}`).join("; ")}`);
      }
    }
    if (!diff.newChapters.length && !diff.goneChapters.length && !diff.renamed.length) lines.push("- The chapter list is the same.");
    if (update) pack.index = liveIndex;
  } catch (error) {
    lines.push(`Could not read the chapter list: ${error instanceof Error ? error.message : error}`);
    problems += 1;
  }

  lines.push("", "## Saved chapters");
  let same = 0;
  for (const [file, saved] of Object.entries(pack.chapters)) {
    try {
      const live = parseNrsChapter(file, await readHtml(`${BASE}${file}`));
      const result = compareChapter(saved, live);
      if (result.identical && result.sameStamp) {
        same += 1;
        continue;
      }
      problems += 1;
      const parts = [];
      if (!result.sameStamp) parts.push(`revision stamp ${saved.revised} -> ${live.revised}`);
      if (result.added.length) parts.push(`${result.added.length} new section(s): ${result.added.slice(0, 8).join(", ")}${result.added.length > 8 ? "…" : ""}`);
      if (result.removed.length) parts.push(`${result.removed.length} removed: ${result.removed.slice(0, 8).join(", ")}${result.removed.length > 8 ? "…" : ""}`);
      if (result.changed.length) parts.push(`${result.changed.length} changed: ${result.changed.slice(0, 8).join(", ")}${result.changed.length > 8 ? "…" : ""}`);
      lines.push(`- **${saved.heading}** — ${parts.join("; ") || "text identical, only the stamp differs"}`);
      if (update) pack.chapters[file] = live;
    } catch (error) {
      problems += 1;
      lines.push(`- ${file}: could not check (${error instanceof Error ? error.message : error})`);
    }
  }
  lines.push("", `${same} of ${Object.keys(pack.chapters).length} saved chapters are identical to the Legislature's site.`);
  if (update) {
    await writeFile(PACK_URL, JSON.stringify(pack));
    lines.push("", "`--update` was used: src/data/nrs-pack.json now holds the live text. Run `npm run build:offenses` next.");
  }
  const report = lines.join("\n") + "\n";
  await writeFile(new URL("../nrs-check-report.md", import.meta.url), report);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
  console.log(report);
  console.log(problems === 0 ? "Everything saved matches the Legislature's site." : `${problems} difference(s) found.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
