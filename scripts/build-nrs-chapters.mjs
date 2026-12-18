// Downloads every NRS chapter from the Nevada Legislature's site into mobile/public/nrs/ so the
// installed web app can open any chapter from its own address (browsers block reading the
// Legislature's site directly). Runs during the GitHub Pages build; failures never stop the build.
// Run by hand: node --experimental-strip-types scripts/build-nrs-chapters.mjs
import { mkdir, writeFile } from "node:fs/promises";
import { parseNrsChapter, parseNrsIndex } from "../src/lib/nrs-parse.ts";

const BASE = "https://www.leg.state.nv.us/nrs/";
const OUT = new URL("../mobile/public/nrs/", import.meta.url);
const WORKERS = 4;
const TRIES = 3;

function decodeNrsBytes(bytes) {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 900));
  const charset = head.match(/charset\s*=\s*["']?\s*([a-z0-9._-]+)/i)?.[1]?.toLowerCase() ?? "";
  if (/1252|latin1|iso-8859-1/.test(charset)) return new TextDecoder("windows-1252").decode(bytes);
  const utf8 = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  if (utf8.includes("\uFFFD")) return new TextDecoder("windows-1252").decode(bytes);
  return utf8;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function readHtml(url) {
  let lastError;
  for (let attempt = 1; attempt <= TRIES; attempt += 1) {
    try {
      const response = await fetch(url, { headers: { Accept: "text/html" }, signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error(`${url} returned ${response.status}`);
      return decodeNrsBytes(new Uint8Array(await response.arrayBuffer()));
    } catch (error) {
      lastError = error;
      await wait(1500 * attempt);
    }
  }
  throw lastError;
}

await mkdir(OUT, { recursive: true });
let index;
try {
  index = parseNrsIndex(await readHtml(BASE));
  if (index.length === 0) throw new Error("The NRS index was empty.");
} catch (error) {
  console.log(`Could not read the NRS index (${error instanceof Error ? error.message : error}). Skipping chapters.`);
  process.exit(0);
}

const chapters = index.flatMap((title) => title.chapters);
let cursor = 0;
let saved = 0;
const failed = [];

async function worker() {
  while (cursor < chapters.length) {
    const chapter = chapters[cursor];
    cursor += 1;
    try {
      const doc = parseNrsChapter(chapter.file, await readHtml(`${BASE}${chapter.file}`));
      const slim = {
        file: doc.file,
        heading: doc.heading,
        revised: doc.revised,
        sections: doc.sections.map(({ id, cite, heading, text }) => ({ id, cite, heading, text })),
      };
      await writeFile(new URL(`${chapter.file}.json`, OUT), JSON.stringify(slim));
      saved += 1;
    } catch (error) {
      failed.push(chapter.file);
      console.log(`FAIL ${chapter.file} ${error instanceof Error ? error.message : error}`);
    }
  }
}

await Promise.all(Array.from({ length: WORKERS }, worker));
await writeFile(
  new URL("stamp.json", OUT),
  JSON.stringify({ generatedAt: new Date().toISOString(), chapters: chapters.length, saved, failed }),
);
console.log(`Saved ${saved} of ${chapters.length} chapters${failed.length ? `, ${failed.length} failed` : ""}.`);
