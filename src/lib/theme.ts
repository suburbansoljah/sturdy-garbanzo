export type Theme = "dark" | "light";

const THEME_KEY = "nrs_theme";
const BAR_COLORS: Record<Theme, string> = { dark: "#0b1218", light: "#f3f6f9" };

export function getTheme(): Theme {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

/** Switches the whole app, the phone's status-bar color, and remembers the choice on this device. */
export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR_COLORS[theme]);
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* storage unavailable; the choice just won't be remembered */
  }
}
