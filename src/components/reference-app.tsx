import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { BookOpen, ChevronDown, ClipboardList, Map as MapIcon, Menu, NotebookPen, Search, Star, X } from "lucide-react";
import { plates, statutes, type Plate, type Statute, type StatuteBadge } from "@/data/reference";
import badgeUrl from "@/assets/nvsp-badge.jpg";
import { CityMap } from "@/components/city-map";
import { NrsLibrary } from "@/components/nrs-library";
import { NotesPage, TUTORIAL_SEEN_KEY } from "@/components/menu-pages";
import { MenuPage, SideMenu, type MenuPageId } from "@/components/side-menu";
import { Tutorial } from "@/components/tutorial";
import { OrdinanceMatches, StatuteText } from "@/components/statute-extras";
import { useBottomNav } from "@/lib/layout-pref";
import { usePortable } from "@/lib/portable";
import { getNrsIndex } from "@/lib/nrs-api";
import { chapterOf } from "@/lib/nrs-cites";
import type { NrsTitle } from "@/lib/nrs-parse";
import { sortByStatute } from "@/lib/statute-order";
import {
  deleteFieldEntry,
  FIELD_CATEGORIES,
  fieldTemplateCsv,
  importFieldFile,
  initFieldDb,
  listFieldEntries,
  saveFieldEntry,
  type FieldEntry,
} from "@/lib/field-db";

const PIN_KEY = "pinnedNRS";

type FilterId =
  | "all"
  | "pinned"
  | "plates"
  | "traffic"
  | "parking"
  | "person"
  | "property"
  | "drugs"
  | "local"
  | "criminal"
  | "supervision";

type DeskTab = "field" | "nrs" | "notes" | "map";

const BOTTOM_ICONS = { field: ClipboardList, nrs: BookOpen, notes: NotebookPen, map: MapIcon } as const;

const TABS: { id: DeskTab; label: string }[] = [
  { id: "field", label: "Common" },
  { id: "nrs", label: "NRS" },
  { id: "notes", label: "Call Notes" },
  { id: "map", label: "Map" },
];

const FILTERS: { id: FilterId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "pinned", label: "Pinned" },
  { id: "plates", label: "Plates" },
  { id: "traffic", label: "Traffic" },
  { id: "parking", label: "Parking" },
  { id: "person", label: "Person" },
  { id: "property", label: "Property" },
  { id: "drugs", label: "Drugs" },
  { id: "local", label: "Local" },
  { id: "criminal", label: "Criminal" },
  { id: "supervision", label: "P&P" },
];

const BADGES: Record<StatuteBadge, string> = {
  "badge-cat-a": "bg-cat-a text-on-dark",
  "badge-cat-b": "bg-cat-b text-ink",
  "badge-cat-c": "bg-cat-c text-ink",
  "badge-cat-d": "bg-cat-d text-ink",
  "badge-cat-e": "bg-cat-e text-ink",
  "badge-misd": "bg-misd text-ink",
  "badge-civil": "bg-civil text-on-dark",
};

function readPins(): string[] {
  try {
    const raw = localStorage.getItem(PIN_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function isParking(statute: Statute) {
  const title = statute.title.toLowerCase();
  return (
    title.includes("parking") ||
    title.includes("tow") ||
    statute.code.includes("331") ||
    statute.code.includes("484B.4") ||
    statute.code.includes("484B.5")
  );
}

function matchesStatute(statute: Statute, query: string) {
  if (!query) return true;
  const blob = [
    statute.code,
    statute.title,
    statute.summary,
    statute.level,
    statute.noc,
    statute.booking,
    ...statute.elements,
  ]
    .join(" ")
    .toLowerCase();
  return blob.includes(query);
}

function matchesEntry(entry: FieldEntry, query: string) {
  if (!query) return true;
  return [entry.code, entry.title, entry.summary, entry.tags, entry.level, entry.category]
    .join(" ")
    .toLowerCase()
    .includes(query);
}

const LOCAL_TITLE = "local";
const SMALL_WORDS = new Set(["a", "an", "and", "as", "at", "by", "for", "in", "of", "on", "or", "the", "to", "with"]);

/** "TITLE 15 — CRIMES AND PUNISHMENTS" -> "Title 15 — Crimes and Punishments". */
function prettyTitle(heading: string) {
  const match = /^TITLE (\S+) — (.+)$/.exec(heading);
  if (!match) return heading;
  const name = match[2]
    .toLowerCase()
    .split(" ")
    .map((word, index) => (index > 0 && SMALL_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
  return `Title ${match[1]} — ${name}`;
}

function entryMatchesFilter(entry: FieldEntry, filter: FilterId, pins: string[]) {
  if (filter === "pinned") return pins.includes(entry.code);
  if (filter === "all") return true;
  const category = entry.category.toLowerCase();
  if (filter === "traffic") return category.includes("traffic");
  if (filter === "parking") return category.includes("park") || category.includes("capitol");
  if (filter === "plates") return category.includes("plate") || category.includes("reg");
  if (filter === "criminal") return category.includes("crim");
  if (filter === "supervision") return category.includes("superv");
  const words = `${entry.tags} ${entry.title}`.toLowerCase();
  if (filter === "person") return /\bperson\b/.test(words);
  if (filter === "property") return /\bproperty\b/.test(words);
  if (filter === "drugs") return /\b(drugs?|controlled substance|marijuana|cannabis|paraphernalia)\b/.test(words);
  if (filter === "local") return !entry.code.toUpperCase().startsWith("NRS") || /\blocal\b/.test(words);
  return false;
}

/** Turns a built-in statute into an editable saved entry with the same data fields. */
function draftFromStatute(statute: Statute): FieldEntry {
  const chip = { person: "Person", property: "Property", drugs: "Drugs", traffic: "Traffic", local: "Local" }[statute.category];
  const category = isParking(statute) ? "Parking & Capitol" : statute.category === "traffic" ? "Traffic" : "Criminal";
  const bullets = statute.elements.map((element) => `• ${element}`).join("\n");
  return {
    code: statute.code,
    category,
    title: statute.title,
    level: statute.level,
    summary: [statute.summary, bullets, `City B/C: ${statute.booking} | County NOC: ${statute.noc}`].filter(Boolean).join("\n"),
    tags: [chip, `NOC ${statute.noc}`, `BK ${statute.booking}`].join(", "),
  };
}

function matchesPlate(plate: Plate, query: string) {
  if (!query) return true;
  return [plate.type, plate.prefix, plate.small, plate.status].join(" ").toLowerCase().includes(query);
}

function matchesFilter(statute: Statute, filter: FilterId, pins: string[]) {
  if (filter === "pinned") return pins.includes(statute.code);
  if (filter === "parking") return isParking(statute);
  if (filter === "all" || filter === "plates") return true;
  return statute.category === filter;
}

export function ReferenceApp() {
  const [tab, setTab] = useState<DeskTab>("field");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterId>("all");
  const [titleFilter, setTitleFilter] = useState("all");
  const [chapterFilter, setChapterFilter] = useState("all");
  const [nrsIndex, setNrsIndex] = useState<NrsTitle[] | null>(null);
  const [pins, setPins] = useState<string[]>([]);
  const [openCodes, setOpenCodes] = useState<string[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [entries, setEntries] = useState<FieldEntry[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeError, setNoticeError] = useState(false);
  const [draft, setDraft] = useState<FieldEntry | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const bottomNav = useBottomNav();
  const portable = usePortable();
  const [tutorialOpen, setTutorialOpen] = useState(() => {
    try {
      return localStorage.getItem(TUTORIAL_SEEN_KEY) === null;
    } catch {
      return false;
    }
  });
  const closeTutorial = () => {
    try {
      localStorage.setItem(TUTORIAL_SEEN_KEY, "1");
    } catch {
      /* storage unavailable; the tutorial may appear again next time */
    }
    setTutorialOpen(false);
  };
  const [menuPage, setMenuPage] = useState<MenuPageId | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const markOnline = () => setOnline(true);
    const markOffline = () => setOnline(false);
    window.addEventListener("online", markOnline);
    window.addEventListener("offline", markOffline);
    return () => {
      window.removeEventListener("online", markOnline);
      window.removeEventListener("offline", markOffline);
    };
  }, []);

  useEffect(() => {
    let cancel = false;
    initFieldDb()
      .then(() => listFieldEntries())
      .then((rows) => {
        if (!cancel) setEntries(rows);
      })
      .catch(() => {
        if (!cancel) {
          setNoticeError(true);
          setNotice("The offline statute list did not open.");
        }
      });
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    setPins(readPins());
  }, []);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const needle = query.trim().toLowerCase();
  const savedCodes = useMemo(
    () => new Set(entries.map((entry) => entry.code.trim().toUpperCase())),
    [entries],
  );

  useEffect(() => {
    let cancel = false;
    getNrsIndex()
      .then((index) => {
        if (!cancel) setNrsIndex(index);
      })
      .catch(() => {});
    return () => {
      cancel = true;
    };
  }, []);

  /** Which NRS Title and chapter each chapter number belongs to. */
  const chapterInfo = useMemo(() => {
    const map = new Map<string, { title: string; name: string }>();
    for (const title of nrsIndex ?? []) for (const chapter of title.chapters) map.set(chapter.code, { title: title.title, name: chapter.name });
    return map;
  }, [nrsIndex]);

  const passesPlace = useMemo(
    () => (code: string) => {
      if (titleFilter === "all") return true;
      const chapter = chapterOf(code);
      if (titleFilter === LOCAL_TITLE) return chapter === null;
      if (chapter === null) return false;
      const info = chapterInfo.get(chapter);
      if (!info || info.title !== titleFilter) return false;
      return chapterFilter === "all" || chapter === chapterFilter;
    },
    [titleFilter, chapterFilter, chapterInfo],
  );

  /** How many charges sit under each Title and chapter, so the lists only offer choices that have something in them. */
  const placeCounts = useMemo(() => {
    const byTitle = new Map<string, number>();
    const byChapter = new Map<string, number>();
    let local = 0;
    const codes = [...entries.map((entry) => entry.code), ...statutes.filter((s) => !savedCodes.has(s.code.trim().toUpperCase())).map((s) => s.code)];
    for (const code of codes) {
      const chapter = chapterOf(code);
      if (chapter === null) {
        local += 1;
        continue;
      }
      const info = chapterInfo.get(chapter);
      if (!info) continue;
      byTitle.set(info.title, (byTitle.get(info.title) ?? 0) + 1);
      byChapter.set(chapter, (byChapter.get(chapter) ?? 0) + 1);
    }
    return { byTitle, byChapter, local };
  }, [entries, savedCodes, chapterInfo]);

  const visibleStatutes = useMemo(
    () =>
      statutes.filter(
        (statute) =>
          !savedCodes.has(statute.code.trim().toUpperCase()) &&
          passesPlace(statute.code) &&
          matchesFilter(statute, filter, pins) &&
          matchesStatute(statute, needle),
      ),
    [filter, needle, pins, savedCodes, passesPlace],
  );

  const visibleEntries = useMemo(
    () =>
      entries.filter(
        (entry) =>
          passesPlace(entry.code) &&
          entryMatchesFilter(entry, filter, pins) &&
          matchesEntry(entry, needle),
      ),
    [entries, filter, needle, pins, passesPlace],
  );

  const listRows = useMemo(
    () =>
      sortByStatute(
        [
          ...visibleEntries.map((entry) => ({ kind: "saved" as const, entry, code: entry.code })),
          ...(filter !== "plates"
            ? visibleStatutes.map((statute) => ({ kind: "built" as const, statute, code: statute.code }))
            : []),
        ],
        (row) => row.code,
      ),
    [filter, visibleEntries, visibleStatutes],
  );

  const visiblePlates = useMemo(
    () => plates.filter((plate) => matchesPlate(plate, needle)),
    [needle],
  );

  const showBuiltIn = filter !== "plates";
  const showPlates = filter === "plates" || (filter === "all" && needle.length > 0 && visiblePlates.length > 0);
  const platePreview = filter === "all" ? visiblePlates.slice(0, 4) : visiblePlates;
  const shownCount = (showBuiltIn ? visibleStatutes.length : 0) + visibleEntries.length;

  function togglePin(code: string) {
    setPins((current) => {
      const next = current.includes(code) ? current.filter((item) => item !== code) : [...current, code];
      localStorage.setItem(PIN_KEY, JSON.stringify(next));
      return next;
    });
  }

  function toggleOpen(code: string) {
    setOpenCodes((current) =>
      current.includes(code) ? current.filter((item) => item !== code) : [...current, code],
    );
  }

  async function copyCite(statute: Statute) {
    const text = [
      `${statute.code} — ${statute.title}`,
      statute.level,
      statute.summary,
      `NOC ${statute.noc} · Booking ${statute.booking}`,
      ...statute.elements.map((element) => `• ${element}`),
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(statute.code);
    } catch {
      setCopied(null);
    }
  }

  async function copyEntry(entry: FieldEntry) {
    const text = [`${entry.code} — ${entry.title}`, entry.level, entry.category, entry.summary, entry.tags]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(entry.code);
    } catch {
      setCopied(null);
    }
  }

  function flash(message: string, isError = false) {
    setNoticeError(isError);
    setNotice(message);
    window.setTimeout(() => setNotice(null), 6000);
  }

  async function refreshEntries() {
    setEntries(await listFieldEntries());
  }

  async function onImport(file: File) {
    try {
      const result = await importFieldFile(file.name, await file.text());
      await refreshEntries();
      flash(`Import complete: ${result.added} added, ${result.updated} updated.`);
    } catch (error) {
      flash(error instanceof Error ? error.message : "Import failed.", true);
    }
  }

  function downloadText(filename: string, contents: string) {
    const blob = new Blob([contents], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  function exportEntries() {
    const payload = entries.map((entry) => ({
      code: entry.code,
      category: entry.category,
      title: entry.title,
      level: entry.level,
      summary: entry.summary,
      tags: entry.tags,
    }));
    downloadText(`nrs_field_db_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(payload, null, 2));
  }

  async function submitDraft(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    if (!draft.code.trim() || !draft.title.trim() || !draft.summary.trim()) return;
    await saveFieldEntry(draft);
    await refreshEntries();
    setDraft(null);
  }

  async function removeEntry(entry: FieldEntry) {
    if (!entry.id) return;
    if (!window.confirm("Remove this statute from the offline list on this device?")) return;
    await deleteFieldEntry(entry.id);
    await refreshEntries();
  }

  const statuteCountLabel = shownCount === 1 ? "1 statute" : `${shownCount} statutes`;
  const plateCountLabel = visiblePlates.length === 1 ? "1 plate" : `${visiblePlates.length} plates`;

  return (
    <div className="flex h-dvh min-h-screen flex-col bg-bg text-fg">
      <header className="safe-top shrink-0 border-b border-border bg-surface">
        <div className="h-0.5 bg-accent" />
        {online ? null : (
          <p className="bg-raised px-4 py-2 text-center text-sm text-muted">
            Undocked. Field cards and saved statutes still work. The map needs the dock.
          </p>
        )}
        <div className="mx-auto max-w-5xl px-4 pt-3 pb-3">
          <div className="flex items-center gap-3">
            <img src={badgeUrl} alt="" className="size-11 shrink-0 rounded-lg object-cover" />
            <div className="min-w-0">
              <p className="font-mono text-xs font-medium tracking-widest text-accent">NV STATE POLICE</p>
              <h1 className="text-lg font-semibold leading-tight">Capitol Police Patrol Assist</h1>
            </div>
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
              aria-haspopup="dialog"
              className={`-mr-2 ml-auto grid size-11 shrink-0 place-items-center rounded-lg text-fg ${bottomNav ? "max-sm:hidden" : ""}`}
            >
              <Menu size={24} />
            </button>
          </div>

          <div className={`mt-3 grid grid-cols-4 gap-2 ${bottomNav ? "max-sm:hidden" : ""}`} role="tablist" data-tour="tabs" aria-label="Reference sections">
            {TABS.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={`min-h-11 rounded-lg border px-1 text-xs font-semibold sm:text-sm ${
                    active
                      ? "border-accent bg-accent text-accent-fg"
                      : "border-border bg-bg text-muted"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {tab === "field" ? (
            <>
              <div className="relative mt-3">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
                  size={18}
                />
                <label htmlFor="field-search" className="sr-only">
                  Search statutes, plate prefixes, NOC, and booking codes
                </label>
                <input
                  id="field-search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search NRS, prefix, NOC, booking…"
                  className="w-full rounded-lg border border-border bg-bg py-3 pr-11 pl-10 text-base text-fg outline-none placeholder:text-muted focus:border-accent"
                  autoComplete="off"
                  enterKeyHint="search"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="absolute top-1/2 right-1 grid size-11 -translate-y-1/2 place-items-center text-muted"
                    aria-label="Clear search"
                  >
                    <X size={18} />
                  </button>
                ) : null}
              </div>

              <div
                className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4"
                role="group"
                aria-label="Filters"
              >
                {FILTERS.map((item) => {
                  const active = filter === item.id;
                  const pinnedCount = item.id === "pinned" ? pins.length : 0;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFilter(item.id)}
                      className={`inline-flex min-h-11 shrink-0 items-center rounded-full border px-3 text-sm font-medium ${
                        active
                          ? "border-accent bg-accent text-accent-fg"
                          : "border-border bg-bg text-muted"
                      }`}
                    >
                      {item.label}
                      {pinnedCount > 0 ? ` ${pinnedCount}` : ""}
                    </button>
                  );
                })}
              </div>
              {nrsIndex && nrsIndex.length > 0 ? (
                <div className="mt-2 space-y-2">
                  <label className="flex items-center gap-2 text-sm text-muted">
                    <span className="w-16 shrink-0">Title</span>
                    <select
                      value={titleFilter}
                      onChange={(event) => {
                        setTitleFilter(event.target.value);
                        setChapterFilter("all");
                      }}
                      aria-label="NRS Title"
                      className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-bg px-2 text-sm text-fg"
                    >
                      <option value="all">All titles</option>
                      {nrsIndex
                        .filter((title) => (placeCounts.byTitle.get(title.title) ?? 0) > 0)
                        .map((title) => (
                          <option key={title.title} value={title.title}>
                            {prettyTitle(title.title)} ({placeCounts.byTitle.get(title.title)})
                          </option>
                        ))}
                      {placeCounts.local > 0 ? <option value={LOCAL_TITLE}>Local ordinances ({placeCounts.local})</option> : null}
                    </select>
                  </label>
                  {titleFilter !== "all" && titleFilter !== LOCAL_TITLE ? (
                    <label className="flex items-center gap-2 text-sm text-muted">
                      <span className="w-16 shrink-0">Chapter</span>
                      <select
                        value={chapterFilter}
                        onChange={(event) => setChapterFilter(event.target.value)}
                        aria-label="NRS Chapter"
                        className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-bg px-2 text-sm text-fg"
                      >
                        <option value="all">All chapters in this title</option>
                        {(nrsIndex.find((title) => title.title === titleFilter)?.chapters ?? [])
                          .filter((chapter) => (placeCounts.byChapter.get(chapter.code) ?? 0) > 0)
                          .map((chapter) => (
                            <option key={chapter.code} value={chapter.code}>
                              {chapter.code} {chapter.name} ({placeCounts.byChapter.get(chapter.code)})
                            </option>
                          ))}
                      </select>
                    </label>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </header>

      {tab === "field" ? (
        <main className="safe-bottom app-body min-h-0 flex-1 overflow-auto">
          <div className="mx-auto max-w-5xl px-4 pt-4 pb-10">
            <div className="mb-3 flex flex-wrap gap-2">
              <input
                ref={importRef}
                type="file"
                accept=".csv,.json,text/csv,application/json"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void onImport(file);
                }}
              />
              <button type="button" onClick={() => importRef.current?.click()} className="min-h-11 rounded-lg border border-border bg-bg px-3 text-sm font-semibold">
                Import CSV/JSON
              </button>
              <button type="button" onClick={exportEntries} className="min-h-11 rounded-lg border border-border bg-bg px-3 text-sm font-semibold">
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => downloadText("nrs_import_template.csv", fieldTemplateCsv())}
                className="min-h-11 rounded-lg border border-border bg-bg px-3 text-sm font-semibold"
              >
                CSV template
              </button>
              <button
                type="button"
                onClick={() =>
                  setDraft({ code: "", category: "Traffic", title: "", level: "", summary: "", tags: "" })
                }
                className="min-h-11 rounded-lg bg-accent px-3 text-sm font-semibold text-accent-fg"
              >
                Add statute
              </button>
            </div>
            {notice ? (
              <p
                className={`mb-3 rounded-lg border px-3 py-2 text-sm ${
                  noticeError ? "border-cat-a text-cat-a" : "border-cat-e text-fg"
                }`}
              >
                {notice}
              </p>
            ) : null}
            <p className="mb-3 text-sm text-muted" aria-live="polite">
              {filter === "plates"
                ? visibleEntries.length > 0
                  ? `${statuteCountLabel} · ${plateCountLabel}`
                  : plateCountLabel
                : showPlates
                  ? `${statuteCountLabel} · ${plateCountLabel}`
                  : statuteCountLabel}
            </p>

            {showPlates ? (
              <section className="mb-4" aria-label="License plates">
                <div className="mb-2 flex items-end justify-between gap-3">
                  <h2 className="text-sm font-semibold tracking-wide text-fg">Specialty plates</h2>
                  {filter === "all" && visiblePlates.length > platePreview.length ? (
                    <button
                      type="button"
                      onClick={() => setFilter("plates")}
                      className="text-sm font-semibold text-accent"
                    >
                      All {visiblePlates.length}
                    </button>
                  ) : null}
                </div>
                {filter === "plates" ? (
                  <p className="mb-3 text-sm leading-relaxed text-muted">
                    Full-size plates use the listed character count plus the prefix. Small and motorcycle
                    plates are shorter. Lake Tahoe allows 4. Old Timer allows 2.
                  </p>
                ) : null}
                {visiblePlates.length === 0 ? (
                  <EmptyNote>No matching Nevada plate types.</EmptyNote>
                ) : (
                  <ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-2 lg:space-y-0">
                    {platePreview.map((plate) => (
                      <PlateRow key={`${plate.prefix}-${plate.type}`} plate={plate} />
                    ))}
                  </ul>
                )}
              </section>
            ) : null}

            {showBuiltIn && visibleStatutes.length === 0 && visibleEntries.length === 0 ? (
              <EmptyNote>
                {filter === "pinned"
                  ? "No pinned statutes yet. Star one and it stays on this device."
                  : "No matching statutes. Import a CSV or add one on this device."}
              </EmptyNote>
            ) : null}

            {listRows.length > 0 ? (
              <ul className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
                {listRows.map((row) =>
                  row.kind === "saved" ? (
                    <li key={`saved-${row.entry.id ?? row.entry.code}`}>
                      <SavedCard
                        entry={row.entry}
                        pinned={pins.includes(row.entry.code)}
                        open={openCodes.includes(row.entry.code)}
                        copied={copied === row.entry.code}
                        onToggleOpen={() => toggleOpen(row.entry.code)}
                        onTogglePin={() => togglePin(row.entry.code)}
                        onCopy={() => void copyEntry(row.entry)}
                        onEdit={() => setDraft(row.entry)}
                        onDelete={() => void removeEntry(row.entry)}
                      />
                    </li>
                  ) : (
                    <li key={`built-${row.statute.code}`}>
                      <StatuteCard
                        statute={row.statute}
                        pinned={pins.includes(row.statute.code)}
                        open={openCodes.includes(row.statute.code)}
                        copied={copied === row.statute.code}
                        onToggleOpen={() => toggleOpen(row.statute.code)}
                        onTogglePin={() => togglePin(row.statute.code)}
                        onCopy={() => void copyCite(row.statute)}
                        onEdit={() => setDraft(draftFromStatute(row.statute))}
                      />
                    </li>
                  ),
                )}
              </ul>
            ) : null}

            <p className="mt-8 text-center text-xs leading-relaxed text-muted">
              Saved statutes stay on this device, including when the Toughpad is undocked. Import uses
              code, category, title, level, summary, and tags. Confirm a statute before you charge or book.
            </p>
          </div>
        </main>
      ) : null}

      {tab === "nrs" ? (
        <div className="safe-bottom app-body min-h-0 flex-1 overflow-auto">
          <NrsLibrary />
        </div>
      ) : null}

      {tab === "notes" ? (
        <div className="safe-bottom app-body min-h-0 flex-1 overflow-auto">
          <div className="mx-auto max-w-3xl px-4 py-4">
            <NotesPage />
          </div>
        </div>
      ) : null}

      {tab === "map" ? <CityMap /> : null}

      {bottomNav ? (
        <nav
          className="safe-bottom shrink-0 border-t border-border bg-surface sm:hidden"
          aria-label="Main navigation"
        >
          <div className="grid grid-cols-5" role="tablist" data-tour="tabs" aria-label="Reference sections">
            {TABS.map((item) => {
              const active = tab === item.id;
              const Icon = BOTTOM_ICONS[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${active ? "text-accent" : "text-muted"}`}
                >
                  <Icon size={20} />
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
              aria-haspopup="dialog"
              className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-muted"
            >
              <Menu size={20} />
              Menu
            </button>
          </div>
        </nav>
      ) : null}

      <SideMenu
        showUpdates={Boolean(portable)}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onSelect={(page) => {
          setMenuOpen(false);
          setMenuPage(page);
        }}
      />
      {tutorialOpen ? <Tutorial onClose={closeTutorial} setMenuOpen={setMenuOpen} /> : null}
      {menuPage ? (
        <MenuPage
          portable={portable}
          page={menuPage}
          onBack={() => setMenuPage(null)}
          onNavigate={(page) => {
            if (page === "notes") {
              setMenuPage(null);
              setTab("notes");
            } else {
              setMenuPage(page);
            }
          }}
          onStartTutorial={() => {
            setMenuPage(null);
            setTutorialOpen(true);
          }}
        />
      ) : null}

      {draft ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center">
          <form
            onSubmit={(event) => void submitDraft(event)}
            className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-xl border border-border bg-surface p-4"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">{draft.id ? "Edit statute" : "Add statute"}</h2>
              <button type="button" onClick={() => setDraft(null)} className="grid size-11 place-items-center text-muted" aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="mb-1 block text-muted">Citation</span>
                <input
                  required
                  value={draft.code}
                  onChange={(event) => setDraft({ ...draft, code: event.target.value })}
                  placeholder="NRS 484B.250"
                  className="w-full rounded-lg border border-border bg-bg px-3 py-2"
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-muted">Category</span>
                <select
                  required
                  value={draft.category}
                  onChange={(event) => setDraft({ ...draft, category: event.target.value })}
                  className="w-full rounded-lg border border-border bg-bg px-3 py-2"
                >
                  {FIELD_CATEGORIES.map((category) => (
                    <option key={category}>{category}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm sm:col-span-2">
                <span className="mb-1 block text-muted">Offense / title</span>
                <input
                  required
                  value={draft.title}
                  onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                  className="w-full rounded-lg border border-border bg-bg px-3 py-2"
                />
              </label>
              <label className="block text-sm sm:col-span-2">
                <span className="mb-1 block text-muted">Penalty / level</span>
                <input
                  value={draft.level}
                  onChange={(event) => setDraft({ ...draft, level: event.target.value })}
                  placeholder="Civil infraction / Misdemeanor"
                  className="w-full rounded-lg border border-border bg-bg px-3 py-2"
                />
              </label>
              <label className="block text-sm sm:col-span-2">
                <span className="mb-1 block text-muted">Elements and field notes</span>
                <textarea
                  required
                  rows={4}
                  value={draft.summary}
                  onChange={(event) => setDraft({ ...draft, summary: event.target.value })}
                  className="w-full rounded-lg border border-border bg-bg px-3 py-2"
                />
              </label>
              <label className="block text-sm sm:col-span-2">
                <span className="mb-1 block text-muted">Search keywords</span>
                <input
                  value={draft.tags}
                  onChange={(event) => setDraft({ ...draft, tags: event.target.value })}
                  placeholder="stop sign, yield, intersection"
                  className="w-full rounded-lg border border-border bg-bg px-3 py-2"
                />
              </label>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setDraft(null)} className="min-h-11 rounded-lg border border-border px-3 text-sm font-semibold">
                Cancel
              </button>
              <button type="submit" className="min-h-11 rounded-lg bg-accent px-3 text-sm font-semibold text-accent-fg">
                Save offline
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}

function EmptyNote({ children }: { children: string }) {
  return (
    <p className="rounded-xl border border-dashed border-border bg-surface px-4 py-10 text-center text-sm text-muted">
      {children}
    </p>
  );
}

function PlateRow({ plate }: { plate: Plate }) {
  const retired = plate.status.toLowerCase().includes("discontinued");
  return (
    <li className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3 py-3">
      <div className="grid h-12 w-16 shrink-0 place-items-center rounded-md border border-border bg-raised font-mono text-base font-semibold tracking-wider text-accent">
        {plate.prefix}
      </div>
      <div className="min-w-0">
        <p className="font-semibold leading-snug">{plate.type}</p>
        <p className="mt-0.5 text-sm text-muted">
          {plate.detail ?? `Full ${plate.full} · Small ${plate.small}`}
          <span className={retired ? "text-cat-a" : "text-cat-e"}> · {plate.status}</span>
        </p>
      </div>
    </li>
  );
}

function SavedCard({
  entry,
  pinned,
  open,
  copied,
  onToggleOpen,
  onTogglePin,
  onCopy,
  onEdit,
  onDelete,
}: {
  entry: FieldEntry;
  pinned: boolean;
  open: boolean;
  copied: boolean;
  onToggleOpen: () => void;
  onTogglePin: () => void;
  onCopy: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <article className="relative rounded-xl border border-accent/40 bg-surface">
      <button type="button" onClick={onToggleOpen} aria-expanded={open} className="w-full px-4 py-3 pr-14 text-left">
        <p className="font-mono text-sm font-semibold break-words text-accent">{entry.code}</p>
        <span className="mt-2 inline-flex rounded bg-raised px-2 py-0.5 text-xs font-semibold">{entry.category}</span>
        <h2 className="mt-2 text-base font-semibold leading-snug">{entry.title}</h2>
        <p className="mt-1 text-sm leading-relaxed whitespace-pre-line text-muted">{entry.summary}</p>
      </button>
      <button
        type="button"
        onClick={onTogglePin}
        aria-pressed={pinned}
        aria-label={pinned ? `Unpin ${entry.code}` : `Pin ${entry.code}`}
        className="absolute top-1 right-1 grid size-11 place-items-center"
      >
        <Star size={18} className={pinned ? "fill-accent text-accent" : "text-muted"} aria-hidden="true" />
      </button>
      {open ? (
        <div className="border-t border-dashed border-border px-4 py-3 text-sm">
          <p className="text-muted">{entry.level || "Unspecified"}</p>
          {entry.tags ? <p className="mt-1 text-muted">Keywords: {entry.tags}</p> : null}
          <StatuteText code={entry.code} />
          <OrdinanceMatches matchKey={entry.code} />
          <div className="mt-2 flex flex-wrap gap-3">
            <button type="button" onClick={onCopy} className="min-h-11 font-semibold text-accent">
              {copied ? "Copied" : "Copy cite"}
            </button>
            <button type="button" onClick={onEdit} className="min-h-11 font-semibold text-accent">
              Edit
            </button>
            <button type="button" onClick={onDelete} className="min-h-11 font-semibold text-cat-a">
              Delete
            </button>
          </div>
        </div>
      ) : null}
    </article>
  );
}

function StatuteCard({
  statute,
  pinned,
  open,
  copied,
  onToggleOpen,
  onTogglePin,
  onCopy,
  onEdit,
}: {
  statute: Statute;
  pinned: boolean;
  open: boolean;
  copied: boolean;
  onToggleOpen: () => void;
  onTogglePin: () => void;
  onCopy: () => void;
  onEdit: () => void;
}) {
  return (
    <article className="relative rounded-xl border border-border bg-surface">
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={open}
        className="w-full px-4 py-3 pr-14 text-left"
      >
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 font-mono text-sm font-semibold break-words text-accent">
            {statute.code}
          </p>
          <ChevronDown
            aria-hidden="true"
            size={18}
            className={`mt-0.5 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`}
          />
        </div>
        <span
          className={`mt-2 inline-flex rounded px-2 py-0.5 text-xs font-semibold tracking-wide uppercase ${BADGES[statute.badge]}`}
        >
          {statute.level}
        </span>
        <h2 className="mt-2 text-base font-semibold leading-snug">{statute.title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">{statute.summary}</p>
        <div className="mt-3 flex flex-wrap gap-2 font-mono text-xs">
          <span className="rounded-md bg-raised px-2 py-1 text-accent">NOC {statute.noc}</span>
          <span className="rounded-md bg-raised px-2 py-1 text-fg">BK {statute.booking}</span>
        </div>
      </button>

      <button
        type="button"
        onClick={onTogglePin}
        aria-pressed={pinned}
        aria-label={pinned ? `Unpin ${statute.code}` : `Pin ${statute.code}`}
        className="absolute top-1 right-1 grid size-11 place-items-center"
      >
        <Star
          size={18}
          className={pinned ? "fill-accent text-accent" : "text-muted"}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div className="border-t border-dashed border-border px-4 py-3">
          <p className="text-xs font-semibold tracking-wide text-accent">Required elements</p>
          <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm leading-relaxed marker:text-accent">
            {statute.elements.map((element) => (
              <li key={element} className="whitespace-pre-line">{element}</li>
            ))}
          </ol>
          <StatuteText code={statute.code} />
          <OrdinanceMatches matchKey={`b|${statute.code}`} />
          <div className="mt-3 flex flex-wrap gap-4">
            <button type="button" onClick={onCopy} className="inline-flex min-h-11 items-center text-sm font-semibold text-accent">
              {copied ? "Copied" : "Copy cite"}
            </button>
            <button type="button" onClick={onEdit} className="inline-flex min-h-11 items-center text-sm font-semibold text-accent">
              Edit
            </button>
          </div>
        </div>
      ) : null}
    </article>
  );
}
