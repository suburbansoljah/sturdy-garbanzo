import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import badgeUrl from "@/assets/nvsp-badge.jpg";

type TourStep = {
  id: string;
  /** Whether the side menu is open behind this step. */
  menu: boolean;
  /** `data-tour` names of the things to outline. */
  targets: string[];
  title: string;
  body: ReactNode;
};

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <li>
      <span className="font-semibold text-accent">{name}</span>
      <span className="text-muted"> {children}</span>
    </li>
  );
}

const isSmallScreen = () => window.matchMedia("(max-width: 639.98px)").matches;

function buildSteps(): TourStep[] {
  const steps: TourStep[] = [
    {
      id: "tabs",
      menu: false,
      targets: ["tabs"],
      title: "The main buttons",
      body: (
        <ul className="space-y-2 text-sm leading-snug">
          <Row name="Common">
            is for statutes that are most commonly used. It also shows the elements for each crime and lets you add your own entries.
          </Row>
          <Row name="NRS">is the entire NRS library.</Row>
          <Row name="Call Notes">is where you can type quick notes for later report purposes.</Row>
          <Row name="Map">is a jurisdiction locator that helps you see whether you are in City or County jurisdiction.</Row>
        </ul>
      ),
    },
    {
      id: "menu",
      menu: true,
      targets: ["menu-ordinances", "menu-miranda", "menu-directory", "menu-templates", "menu-links"],
      title: "The menu",
      body: (
        <ul className="space-y-2 text-sm leading-snug">
          <Row name="Ordinances">are the City and County ordinances for Las Vegas, North Las Vegas, Henderson, and Clark County.</Row>
          <Row name="Miranda">is the warning for reference. Miranda Read adds the time to your Call Notes.</Row>
          <Row name="Phone Directory">has tap-to-call numbers. Add your own contacts and sections.</Row>
          <Row name="Templates (To Wits)">are ready-to-copy wording for reports. Add your own.</Row>
          <Row name="Links">are quick links to the websites you use. Add your own.</Row>
        </ul>
      ),
    },
    {
      id: "sfst",
      menu: true,
      targets: ["menu-sfst"],
      title: "SFST",
      body: <p className="text-sm leading-snug">A clue tracking aid for the Standardized Field Sobriety Tests.</p>,
    },
    {
      id: "tutorial",
      menu: true,
      targets: ["menu-tutorial"],
      title: "Tutorial",
      body: <p className="text-sm leading-snug">You can revisit and reset this tutorial at any time.</p>,
    },
    {
      id: "light",
      menu: true,
      targets: ["theme-switch"],
      title: "Light mode switch",
      body: <p className="text-sm leading-snug">Switch between the dark and light screens.</p>,
    },
  ];
  if (isSmallScreen()) {
    steps.push({
      id: "bottom",
      menu: true,
      targets: ["nav-switch"],
      title: "Buttons at bottom",
      body: <p className="text-sm leading-snug">On a phone, move the main buttons and the menu button to the bottom of the screen so they are easier to reach.</p>,
    });
  }
  return steps;
}

const buttonBase = "inline-flex min-h-12 items-center justify-center rounded-full px-6 text-base font-semibold";

export function Tutorial({ onClose, setMenuOpen }: { onClose: () => void; setMenuOpen: (open: boolean) => void }) {
  const steps = useMemo(buildSteps, []);
  /** Index 0 is the splash screen; steps start at 1. */
  const [index, setIndex] = useState(0);
  const [rects, setRects] = useState<DOMRect[]>([]);
  const [viewport, setViewport] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const total = steps.length + 1;
  const step = index > 0 ? steps[index - 1] : null;

  useEffect(() => {
    setMenuOpen(Boolean(step?.menu));
  }, [step, setMenuOpen]);

  useEffect(() => () => setMenuOpen(false), [setMenuOpen]);

  const measure = useCallback(() => {
    setViewport({ w: window.innerWidth, h: window.innerHeight });
    if (!step) {
      setRects([]);
      return;
    }
    const found: DOMRect[] = [];
    for (const name of step.targets) {
      const element = [...document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)].find((item) => {
        const box = item.getBoundingClientRect();
        return box.width > 0 && box.height > 0;
      });
      if (element) found.push(element.getBoundingClientRect());
    }
    setRects(found);
  }, [step]);

  useLayoutEffect(() => {
    measure();
    const early = window.setTimeout(measure, 120);
    const late = window.setTimeout(measure, 380);
    window.addEventListener("resize", measure);
    return () => {
      window.clearTimeout(early);
      window.clearTimeout(late);
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const next = () => (index + 1 >= total ? onClose() : setIndex(index + 1));
  const back = () => setIndex(Math.max(0, index - 1));

  if (!step) {
    return (
      <div role="dialog" aria-modal="true" aria-label="Welcome" className="safe-top safe-bottom fixed inset-0 z-[70] flex flex-col items-center justify-center overflow-auto bg-bg px-6 py-8 text-center text-fg">
        <img src={badgeUrl} alt="" className="size-28 rounded-2xl object-cover shadow-lg" />
        <h1 className="mt-6 text-3xl font-semibold leading-tight">Capitol Police Patrol Assist</h1>
        <p className="mt-4 max-w-sm text-base leading-relaxed text-muted">
          This app is designed to work online and offline. Certain features require an active connection. All data is stored locally and is not
          synced.
        </p>
        <button type="button" onClick={next} className={`${buttonBase} mt-8 min-w-40 bg-accent text-accent-fg`}>
          Next
        </button>
        <button type="button" onClick={onClose} className="mt-3 min-h-11 px-4 text-sm text-muted">
          Skip tutorial
        </button>
      </div>
    );
  }

  const top = rects.length ? Math.min(...rects.map((rect) => rect.top)) : 0;
  const bottom = rects.length ? Math.max(...rects.map((rect) => rect.bottom)) : 0;
  const placeBelow = rects.length === 0 ? false : (top + bottom) / 2 < viewport.h / 2;
  const cardStyle = !rects.length
    ? { top: "50%", transform: "translateY(-50%)" }
    : placeBelow
      ? { top: Math.min(bottom + 14, viewport.h - 120) }
      : { bottom: Math.max(viewport.h - top + 14, 12) };
  const room = rects.length ? (placeBelow ? viewport.h - bottom - 28 : top - 28) : viewport.h * 0.8;

  return (
    <div role="dialog" aria-modal="true" aria-label="Tutorial" className="fixed inset-0 z-[70]">
      <div className="absolute inset-0 bg-black/45" />
      {rects.map((rect, i) => (
        <div
          key={i}
          className="pointer-events-none fixed rounded-xl border-[3px] border-accent shadow-[0_0_0_4px_rgba(0,0,0,0.25)]"
          style={{ top: rect.top - 4, left: rect.left - 4, width: rect.width + 8, height: rect.height + 8 }}
        />
      ))}
      <div className="fixed right-3 left-3 mx-auto max-w-md overflow-auto rounded-2xl border border-border bg-surface p-4 text-fg shadow-2xl" style={{ ...cardStyle, maxHeight: Math.max(160, room) }}>
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold">{step.title}</h2>
          <span className="shrink-0 pt-1 font-mono text-xs text-muted">
            {index + 1} / {total}
          </span>
        </div>
        <div className="mt-2">{step.body}</div>
        <div className="mt-4 flex items-center justify-between gap-2">
          <button type="button" onClick={onClose} className="min-h-11 px-2 text-sm text-muted">
            Skip
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={back} className={`${buttonBase} min-h-11 border border-border bg-raised px-5 text-fg`}>
              Back
            </button>
            <button type="button" onClick={next} className={`${buttonBase} min-h-11 bg-accent px-5 text-accent-fg`}>
              {index + 1 >= total ? "Done" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
