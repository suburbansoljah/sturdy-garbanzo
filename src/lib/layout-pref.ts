import { useSyncExternalStore } from "react";

const NAV_KEY = "nrs_nav";
const CHANGE_EVENT = "nrs-layout-change";

export function getBottomNav(): boolean {
  return document.documentElement.dataset.nav === "bottom";
}

/** Moves the main buttons to the bottom of the screen (small screens only) and remembers the choice. */
export function setBottomNav(on: boolean) {
  if (on) document.documentElement.dataset.nav = "bottom";
  else delete document.documentElement.dataset.nav;
  try {
    if (on) localStorage.setItem(NAV_KEY, "bottom");
    else localStorage.removeItem(NAV_KEY);
  } catch {
    /* storage unavailable; the choice just won't be remembered */
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(listener: () => void) {
  window.addEventListener(CHANGE_EVENT, listener);
  return () => window.removeEventListener(CHANGE_EVENT, listener);
}

export function useBottomNav(): boolean {
  return useSyncExternalStore(subscribe, getBottomNav, () => false);
}
