import type { OffenseBrief } from "@/lib/offense-elements";
import { isNrsFile, type NrsChapterDoc, type NrsTitle } from "@/lib/nrs-parse";

/**
 * The whole NRS ships with the app as small files: nrs/index.json and one file per chapter
 * (built from the text library in nrs-library/ by scripts/build-nrs-library.mjs). Nothing here
 * needs the Legislature's website.
 */
const MAX_CACHED_CHAPTERS = 8;
const chapterCache = new Map<string, Promise<NrsChapterDoc>>();
let indexCache: Promise<NrsTitle[]> | null = null;

async function readJson<T>(name: string): Promise<T> {
  const response = await fetch(new URL(`nrs/${name}`, document.baseURI), { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${name} could not be loaded`);
  return (await response.json()) as T;
}

export function fetchNrsIndex(): Promise<NrsTitle[]> {
  indexCache ??= readJson<NrsTitle[]>("index.json").catch((error: unknown) => {
    indexCache = null;
    throw error;
  });
  return indexCache;
}

let offensesCache: Promise<OffenseBrief[]> | null = null;

/** The Crime Elements list, built with the NRS files. */
export function fetchNrsOffenses(): Promise<OffenseBrief[]> {
  offensesCache ??= readJson<OffenseBrief[]>("offenses.json").catch((error: unknown) => {
    offensesCache = null;
    throw error;
  });
  return offensesCache;
}

export function fetchNrsChapter(file: string): Promise<NrsChapterDoc> {
  if (!isNrsFile(file)) return Promise.reject(new Error("Unknown chapter"));
  const cached = chapterCache.get(file);
  if (cached) {
    // Move to the end so the least recently used chapter is dropped first.
    chapterCache.delete(file);
    chapterCache.set(file, cached);
    return cached;
  }
  const pending = readJson<NrsChapterDoc>(`${file}.json`);
  pending.catch(() => chapterCache.delete(file));
  chapterCache.set(file, pending);
  if (chapterCache.size > MAX_CACHED_CHAPTERS) {
    const oldest = chapterCache.keys().next().value;
    if (oldest !== undefined) chapterCache.delete(oldest);
  }
  return pending;
}
