import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";

/** The jurisdiction finder page is published with the app (mobile/public/jurisdiction/index.html). */
const PAGE = "jurisdiction/index.html";
/** The map library the page uses. The service worker saves it, so the page can open again offline. */
const MAP_LIBRARY = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";

export function CityMap() {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [libraryReady, setLibraryReady] = useState(false);
  const pageUrl = new URL(PAGE, document.baseURI).href;
  const native = Capacitor.isNativePlatform();

  useEffect(() => {
    const markOnline = () => setOnline(true);
    const markOffline = () => setOnline(false);
    window.addEventListener("online", markOnline);
    window.addEventListener("offline", markOffline);
    if (!navigator.geolocation || !navigator.onLine) {
      return () => {
        window.removeEventListener("online", markOnline);
        window.removeEventListener("offline", markOffline);
      };
    }
    navigator.geolocation.getCurrentPosition(
      () => {},
      () => {},
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 15000 },
    );
    return () => {
      window.removeEventListener("online", markOnline);
      window.removeEventListener("offline", markOffline);
    };
  }, []);

  useEffect(() => {
    if (online) return;
    let cancel = false;
    const check = typeof caches === "undefined" ? Promise.resolve(undefined) : caches.match(MAP_LIBRARY);
    check.then((hit) => {
      if (!cancel) setLibraryReady(Boolean(hit));
    });
    return () => {
      cancel = true;
    };
  }, [online]);

  const canShow = online || libraryReady;

  return (
    <div className="safe-bottom app-body flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2">
        <p className="text-sm text-muted">Clark County Jurisdiction Finder – INTERNET CONNECTION REQUIRED</p>
        {native ? null : (
          <a
            href={pageUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-accent"
          >
            Full screen
          </a>
        )}
      </div>
      {!online && libraryReady ? (
        <p className="border-b border-border px-4 py-2 text-sm text-muted">
          You are offline. The map pictures and address search are unavailable, but “Use my current location” still checks the jurisdiction.
        </p>
      ) : null}
      {canShow ? (
        <iframe
          title="Which jurisdiction am I in"
          src={pageUrl}
          allow="geolocation"
          className="min-h-0 w-full flex-1 border-0 bg-surface"
        />
      ) : (
        <p className="px-4 py-10 text-center text-sm text-muted">
          The jurisdiction map needs an internet connection the first time it opens. Field cards and saved statutes still work.
        </p>
      )}
    </div>
  );
}
