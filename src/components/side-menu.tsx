import { useEffect, useRef, useState, type ComponentType } from "react";
import { ArrowLeft, CircleHelp, ClipboardCheck, Download, FileText, Info, Landmark, Link2, Phone, RefreshCw, Scale, X } from "lucide-react";
import type { PortableStatus } from "@/lib/portable";
import {
  AboutPage,
  DirectoryPage,
  DownloadsPage,
  LinksPage,
  MirandaPage,
  TemplatesPage,
  TutorialPage,
  UpdatesPage,
} from "@/components/menu-pages";
import { LocalCodes } from "@/components/local-codes";
import { SfstPage } from "@/components/sfst";
import { getTheme, setTheme } from "@/lib/theme";
import { setBottomNav, useBottomNav } from "@/lib/layout-pref";

export type MenuPageId = "about" | "notes" | "ordinances" | "miranda" | "sfst" | "directory" | "templates" | "downloads" | "links" | "tutorial" | "updates";

const MENU_ITEMS: { id: MenuPageId; label: string; icon: ComponentType<{ size?: number }> }[] = [
  { id: "ordinances", label: "Ordinances", icon: Landmark },
  { id: "miranda", label: "Miranda", icon: Scale },
  { id: "sfst", label: "SFST", icon: ClipboardCheck },
  { id: "directory", label: "Phone Directory", icon: Phone },
  { id: "templates", label: "Templates", icon: FileText },
  { id: "downloads", label: "Downloads", icon: Download },
  { id: "links", label: "Links", icon: Link2 },
  { id: "tutorial", label: "Tutorial", icon: CircleHelp },
  { id: "about", label: "About", icon: Info },
];

const PAGE_TITLES: Record<MenuPageId, string> = {
  about: "About",
  notes: "Call Notes",
  ordinances: "Ordinances",
  miranda: "Miranda",
  sfst: "SFST",
  directory: "Phone Directory",
  templates: "Templates",
  downloads: "Downloads",
  links: "Links",
  tutorial: "Tutorial",
  updates: "Updates",
};

export function SideMenu({
  open,
  onClose,
  onSelect,
  showUpdates = false,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (page: MenuPageId) => void;
  showUpdates?: boolean;
}) {
  const items = showUpdates
    ? [...MENU_ITEMS.slice(0, -1), { id: "updates" as MenuPageId, label: "Updates", icon: RefreshCw }, ...MENU_ITEMS.slice(-1)]
    : MENU_ITEMS;
  const closeRef = useRef<HTMLButtonElement>(null);
  const [light, setLight] = useState(() => getTheme() === "light");
  const bottomNav = useBottomNav();

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        aria-label="Close menu"
        onClick={onClose}
        className="absolute inset-0 bg-black/60"
        tabIndex={-1}
      />
      <nav
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className="slide-in-right safe-top absolute top-0 right-0 flex h-full w-72 max-w-[85vw] flex-col border-l border-border bg-surface shadow-2xl"
      >
        <div className="flex items-center justify-between px-4 py-3">
          <p className="font-mono text-xs font-medium tracking-widest text-accent">MENU</p>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="grid size-11 place-items-center rounded-lg text-muted"
          >
            <X size={20} />
          </button>
        </div>
        <ul className="flex-1 overflow-auto px-2">
          {items.map(({ id, label, icon: Icon }) => (
            <li key={id}>
              <button
                type="button"
                data-tour={`menu-${id}`}
                onClick={() => onSelect(id)}
                className="flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-base text-fg active:bg-raised"
              >
                <span className="text-accent">
                  <Icon size={20} />
                </span>
                {label}
              </button>
            </li>
          ))}
        </ul>
        <div className="safe-bottom border-t border-border px-5">
          <div data-tour="theme-switch" className="flex min-h-14 items-center justify-between">
            <span id="theme-switch-label" className="text-base text-fg">
              Light mode
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={light}
              aria-labelledby="theme-switch-label"
              onClick={() => {
                const next = !light;
                setLight(next);
                setTheme(next ? "light" : "dark");
              }}
              className={`relative h-7 w-12 shrink-0 rounded-full border border-border transition-colors ${light ? "bg-accent" : "bg-raised"}`}
            >
              <span
                className={`absolute top-0.5 left-0.5 size-6 rounded-full bg-on-dark shadow transition-transform ${light ? "translate-x-5" : ""}`}
              />
            </button>
          </div>
          <div data-tour="nav-switch" className="flex min-h-14 items-center justify-between sm:hidden">
            <span id="nav-switch-label" className="text-base text-fg">
              Buttons at bottom
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={bottomNav}
              aria-labelledby="nav-switch-label"
              onClick={() => setBottomNav(!bottomNav)}
              className={`relative h-7 w-12 shrink-0 rounded-full border border-border transition-colors ${bottomNav ? "bg-accent" : "bg-raised"}`}
            >
              <span
                className={`absolute top-0.5 left-0.5 size-6 rounded-full bg-on-dark shadow transition-transform ${bottomNav ? "translate-x-5" : ""}`}
              />
            </button>
          </div>
        </div>
      </nav>
    </div>
  );
}

export function MenuPage({ page, onBack, onNavigate, onStartTutorial, portable }: { page: MenuPageId; onBack: () => void; onNavigate: (page: MenuPageId) => void; onStartTutorial: () => void; portable: PortableStatus | null }) {
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg text-fg">
      <header className="safe-top shrink-0 border-b border-border bg-surface">
        <div className="h-0.5 bg-accent" />
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-2 py-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="grid size-11 place-items-center rounded-lg text-fg"
          >
            <ArrowLeft size={22} />
          </button>
          <h2 className="text-lg font-semibold">{PAGE_TITLES[page]}</h2>
        </div>
      </header>
      <main className={`safe-bottom min-h-0 flex-1 ${page === "ordinances" ? "overflow-hidden" : "overflow-auto"}`}>
        {page === "ordinances" ? (
          <div className="mx-auto h-full max-w-3xl">
            <LocalCodes />
          </div>
        ) : null}
        <div className={`mx-auto max-w-3xl px-4 py-4 ${page === "ordinances" ? "hidden" : ""}`}>
          {page === "about" ? <AboutPage /> : null}
          {page === "miranda" ? <MirandaPage onGoToNotes={() => onNavigate("notes")} /> : null}
          {page === "sfst" ? <SfstPage onGoToNotes={() => onNavigate("notes")} /> : null}
          {page === "directory" ? <DirectoryPage /> : null}
          {page === "templates" ? <TemplatesPage /> : null}
          {page === "downloads" ? <DownloadsPage /> : null}
          {page === "links" ? <LinksPage /> : null}
          {page === "updates" && portable ? <UpdatesPage status={portable} /> : null}
          {page === "tutorial" ? <TutorialPage onStart={onStartTutorial} /> : null}
        </div>
      </main>
    </div>
  );
}
