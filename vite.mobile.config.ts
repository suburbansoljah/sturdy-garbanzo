import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import type { Plugin } from "vite";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/**
 * Android WebView drops module scripts marked crossorigin, which leaves a blank screen.
 * Strip the crossorigin attribute only. The script must stay type="module": the bundle uses
 * import.meta (asset URLs and chunk loading), which is a syntax error in a classic script.
 */
function androidShellPlugin(): Plugin {
  return {
    name: "android-shell",
    transformIndexHtml(html) {
      return html.replace(/ crossorigin/g, "");
    },
  };
}

/** Lists the files in mobile/public/downloads so the Downloads page needs no hand-edited list. */
function listDownloads() {
  const dir = resolve(import.meta.dirname, "mobile/public/downloads");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => !name.startsWith(".") && !/^readme/i.test(name) && statSync(resolve(dir, name)).isFile())
    .sort((a, b) => a.localeCompare(b))
    .map((file) => ({
      file,
      title: file.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim(),
      size: statSync(resolve(dir, file)).size,
      hash: createHash("md5").update(readFileSync(resolve(dir, file))).digest("hex"),
    }));
}

/** When the NRS chapters were last downloaded; part of the cache name so new copies replace old ones. */
function nrsStamp() {
  try {
    return String(JSON.parse(readFileSync(resolve(import.meta.dirname, "mobile/public/nrs/stamp.json"), "utf8")).generatedAt ?? "");
  } catch {
    return "";
  }
}

/** Fingerprint of the jurisdiction map page; part of the cache name so a new page replaces the saved one. */
function mapPageHash() {
  try {
    return createHash("md5").update(readFileSync(resolve(import.meta.dirname, "mobile/public/jurisdiction/index.html"))).digest("hex").slice(0, 8);
  } catch {
    return "";
  }
}

/** Cache the built app so the Toughpad keeps working after it leaves the dock. */
/**
 * Lists every published file with a fingerprint. The portable program reads this list to find out
 * which files changed. The NRS chapter files are left out: the portable program fetches those one at a time.
 */
export function writeSiteManifest(outDir: string) {
  const files: { path: string; hash: string; size: number }[] = [];
  const walk = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const full = resolve(directory, entry.name);
      const path = relative(outDir, full).split("\\").join("/");
      if (entry.isDirectory()) {
        if (path !== "nrs") walk(full);
      } else if (path !== "site-manifest.json" && path !== "sw.js" && !path.endsWith(".map")) {
        const bytes = readFileSync(full);
        files.push({ path, hash: createHash("sha256").update(bytes).digest("hex"), size: bytes.length });
      }
    }
  };
  walk(outDir);
  files.sort((a, b) => a.path.localeCompare(b.path));
  writeFileSync(resolve(outDir, "site-manifest.json"), JSON.stringify({ generated: new Date().toISOString(), files }));
}

function pwaPlugin(): Plugin {
  let outDir = "";
  return {
    name: "mdc-pwa",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      if (outDir && existsSync(outDir)) writeSiteManifest(outDir);
    },
    apply: "build",
    generateBundle(_, bundle) {
      const downloads = listDownloads();
      this.emitFile({
        type: "asset",
        fileName: "downloads.json",
        source: JSON.stringify(downloads.map(({ file, title, size }) => ({ file, title, size }))),
      });
      const assets = [
        ...new Set([
          "./index.html",
          "./manifest.webmanifest",
          "./icons/icon-192.png",
          "./icons/icon-512.png",
          "./downloads.json",
          "./jurisdiction/index.html",
          ...downloads.map(({ file }) => `./downloads/${encodeURIComponent(file)}`),
          ...Object.keys(bundle)
            .filter((name) => !name.endsWith(".map"))
            .map((name) => `./${name}`),
        ]),
      ];
      const source = `const CACHE = ${JSON.stringify(`nvsp-${assets.length}-${assets.join("").length}-${createHash("md5").update(downloads.map((d) => d.hash).join("") + nrsStamp() + mapPageHash()).digest("hex").slice(0, 8)}`)};
const SHELL = ${JSON.stringify(assets)};
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE && key !== "nrs-live" && key !== "map-libs").map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin === "https://www.leg.state.nv.us") {
    event.respondWith(networkThenCache(request, "nrs-live"));
    return;
  }
  if (url.hostname === "cdnjs.cloudflare.com" && url.pathname.includes("/leaflet/")) {
    event.respondWith(cacheThenNetwork(request, "map-libs"));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    const appRoot = new URL("./", self.location).pathname;
    const isApp = url.pathname === appRoot || url.pathname === appRoot + "index.html";
    event.respondWith(isApp ? openApp(request) : openPage(request));
    return;
  }
  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
      }
      return response;
    })),
  );
});
function networkThenCache(request, name) {
  return fetch(request).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(name).then((cache) => cache.put(request, copy));
    }
    return response;
  }).catch(async () => (await caches.match(request)) || new Response("Offline", { status: 503, headers: { "content-type": "text/plain" } }));
}
function cacheThenNetwork(request, name) {
  return caches.match(request).then((cached) => cached || fetch(request).then((response) => {
    if (response.ok || response.type === "opaque") {
      const copy = response.clone();
      caches.open(name).then((cache) => cache.put(request, copy));
    }
    return response;
  }));
}
async function openPage(request) {
  const cached = await caches.match(request, { ignoreSearch: true });
  if (cached) return cached;
  try {
    return await fetch(request);
  } catch {
    return new Response("Offline", { status: 503, headers: { "content-type": "text/plain" } });
  }
}
async function openApp(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE);
      cache.put("./index.html", response.clone());
    }
    return response;
  } catch {
    return (await caches.match("./index.html")) || new Response("Offline", { status: 503, headers: { "content-type": "text/plain" } });
  }
}
`;
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

export default defineConfig({
  root: resolve(import.meta.dirname, "mobile"),
  envDir: resolve(import.meta.dirname),
  base: "./",
  plugins: [react(), tailwindcss(), androidShellPlugin(), pwaPlugin()],
  resolve: {
    alias: [
      { find: "@", replacement: resolve(import.meta.dirname, "src") },
    ],
  },
  build: {
    outDir: resolve(import.meta.dirname, "dist-mobile"),
    emptyOutDir: true,
    modulePreload: false,
    target: "es2020",
    assetsInlineLimit: 100000,
  },
});
