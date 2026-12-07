// Rebuilds src/data/offenses.json from the NRS text already saved in src/data/nrs-pack.json.
// Run: node --experimental-strip-types scripts/build-offenses.mjs
import { readFile, writeFile } from "node:fs/promises";
import { summarizeOffense } from "../src/lib/offense-elements.ts";
import { compareStatutes } from "../src/lib/statute-order.ts";

const pack = JSON.parse(await readFile(new URL("../src/data/nrs-pack.json", import.meta.url), "utf8"));
const chapterNames = new Map();
for (const title of pack.index) for (const chapter of title.chapters) chapterNames.set(chapter.file, `${chapter.code} ${chapter.name}`);

const offenses = [];
for (const [file, doc] of Object.entries(pack.chapters)) {
  for (const section of doc.sections) {
    const brief = summarizeOffense(section, file, chapterNames.get(file) ?? "");
    if (brief) offenses.push(brief);
  }
}
offenses.sort((a, b) => compareStatutes(`NRS ${a.cite}`, `NRS ${b.cite}`));
await writeFile(new URL("../src/data/offenses.json", import.meta.url), JSON.stringify(offenses));
console.log(`wrote ${offenses.length} offenses`);
