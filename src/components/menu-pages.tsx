import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Capacitor } from "@capacitor/core";
import { Check, Copy, Download, ExternalLink, Phone, Plus, Trash2 } from "lucide-react";
import directoryData from "@/data/directory.json";
import linkData from "@/data/links.json";
import templateData from "@/data/templates.json";
import { ConfirmButton } from "@/components/confirm-button";
import { LIBRARY_VERSION } from "@/lib/field-db";

/** Where the published site lives. The Android app opens downloads from here in the phone's browser. */
const HOSTED_BASE_URL = "https://suburbansoljah.github.io/sturdy-garbanzo/";
const APP_VERSION = "0.1.0-beta.1";

export const TUTORIAL_SEEN_KEY = "nrs_tutorial_seen";

const inputClass =
  "w-full rounded-lg border border-border bg-bg px-3 py-3 text-base text-fg outline-none placeholder:text-muted focus:border-accent";
const cardClass = "rounded-xl border border-border bg-surface p-4";
const buttonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border bg-bg px-4 text-sm font-semibold text-fg";
const primaryButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg";

function readStore(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStore(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

function removeStore(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* storage unavailable */
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/* ---------------------------------- About --------------------------------- */

export function AboutPage() {
  return (
    <div className="space-y-4">
      <section className={cardClass}>
        <p className="font-mono text-xs font-medium tracking-widest text-accent">NV STATE POLICE</p>
        <h3 className="mt-1 text-xl font-semibold">Capitol Police Patrol Assist</h3>
        <p className="mt-3 text-base text-muted">
          An offline field reference for NRS statutes, plate prefixes, local codes, and booking codes. Everything
          works without a connection once the app has loaded; the map needs a connection.
        </p>
      </section>
      <section className={cardClass}>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-muted">App version</dt>
            <dd>
              {APP_VERSION}
              <span className="ml-2 rounded-full bg-accent px-2 py-0.5 align-middle text-[11px] font-semibold tracking-wide text-accent-fg">
                BETA
              </span>
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Charge library</dt>
            <dd>{LIBRARY_VERSION}</dd>
          </div>
        </dl>
      </section>
      <p className="px-1 text-sm text-muted">
        Reference only. Verify against the current statute or local code before taking action.
      </p>
    </div>
  );
}

/* ---------------------------------- Notes --------------------------------- */

const NOTES_KEY = "nrs_call_notes";
const EXPIRY_KEY = "nrs_call_notes_expiry_hours";
const EXPIRY_OPTIONS = [
  { hours: 4, label: "4 hours" },
  { hours: 12, label: "12 hours" },
  { hours: 24, label: "24 hours" },
  { hours: 0, label: "Never" },
];
const DEFAULT_EXPIRY_HOURS = 12;

type NotesState = { text: string; updatedAt: number };

function loadExpiryHours(): number {
  const stored = Number(readStore(EXPIRY_KEY));
  return EXPIRY_OPTIONS.some((option) => option.hours === stored) && readStore(EXPIRY_KEY) !== null
    ? stored
    : DEFAULT_EXPIRY_HOURS;
}

function isExpired(notes: NotesState, hours: number, now: number) {
  return hours > 0 && notes.text !== "" && now - notes.updatedAt >= hours * 3_600_000;
}

function loadNotes(hours: number): NotesState {
  const empty: NotesState = { text: "", updatedAt: Date.now() };
  const raw = readStore(NOTES_KEY);
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(raw) as Partial<NotesState>;
    if (typeof parsed.text !== "string" || typeof parsed.updatedAt !== "number") return empty;
    const notes = { text: parsed.text, updatedAt: parsed.updatedAt };
    if (isExpired(notes, hours, Date.now())) {
      removeStore(NOTES_KEY);
      return empty;
    }
    return notes;
  } catch {
    return empty;
  }
}

function formatRemaining(ms: number) {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function NotesPage() {
  const [hours, setHours] = useState(loadExpiryHours);
  const [notes, setNotes] = useState<NotesState>(() => loadNotes(loadExpiryHours()));
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);

  const reset = useCallback(() => {
    removeStore(NOTES_KEY);
    setNotes({ text: "", updatedAt: Date.now() });
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (isExpired(notes, hours, now)) reset();
  }, [notes, hours, now, reset]);

  function updateText(text: string) {
    const next = { text, updatedAt: Date.now() };
    setNotes(next);
    setNow(next.updatedAt);
    if (text === "") removeStore(NOTES_KEY);
    else writeStore(NOTES_KEY, JSON.stringify(next));
  }

  function updateHours(value: number) {
    setHours(value);
    writeStore(EXPIRY_KEY, String(value));
  }

  function insertTime() {
    const stamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
    updateText(notes.text ? `${notes.text.replace(/\s+$/, "")}\n${stamp} ` : `${stamp} `);
  }

  async function copyNotes() {
    if (!(await copyText(notes.text))) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  const remaining =
    hours > 0 && notes.text ? formatRemaining(notes.updatedAt + hours * 3_600_000 - now) : null;

  return (
    <div className="space-y-3">
      <textarea
        value={notes.text}
        onChange={(event) => updateText(event.target.value)}
        placeholder="Type notes for this call. They save automatically on this device."
        aria-label="Call notes"
        rows={12}
        className={`${inputClass} min-h-64 resize-y leading-relaxed`}
      />
      <p className="px-1 text-sm text-muted">
        {notes.text
          ? remaining
            ? `Saved. Clears automatically in ${remaining} if you stop editing.`
            : "Saved. Stays until you start a new call."
          : "Nothing saved yet."}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={insertTime} className={buttonClass}>
          <Plus size={16} /> Time
        </button>
        <button type="button" onClick={() => void copyNotes()} disabled={!notes.text} className={`${buttonClass} disabled:opacity-40`}>
          {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copied" : "Copy"}
        </button>
        <ConfirmButton
          onConfirm={reset}
          skipConfirm={!notes.text}
          confirmLabel="Tap again to clear notes"
          className={primaryButtonClass}
        >
          <Trash2 size={16} /> New call (reset)
        </ConfirmButton>
      </div>
      <label className="block pt-2 text-sm">
        <span className="mb-1 block text-muted">Clear notes automatically after</span>
        <select value={hours} onChange={(event) => updateHours(Number(event.target.value))} className={inputClass}>
          {EXPIRY_OPTIONS.map((option) => (
            <option key={option.hours} value={option.hours}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/* -------------------------------- Miranda -------------------------------- */

const MIRANDA_WARNING = [
  "You have the right to remain silent.",
  "Anything you say can be used against you in a court of law.",
  "You have the right to the presence of an attorney.",
  "If you cannot afford an attorney, one will be appointed to you.",
  "Do you understand these rights?",
];

export function formatStamp(date: Date) {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${two(date.getMonth() + 1)}/${two(date.getDate())}/${date.getFullYear()} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** Adds text to the end of the saved call notes, the same notes the Call Notes page shows. */
export function appendToCallNotes(addition: string) {
  const current = loadNotes(loadExpiryHours());
  const text = current.text ? `${current.text.replace(/\s+$/, "")}\n\n${addition}` : addition;
  writeStore(NOTES_KEY, JSON.stringify({ text, updatedAt: Date.now() }));
}

export function MirandaPage({ onGoToNotes }: { onGoToNotes: () => void }) {
  function markRead() {
    const stamp = formatStamp(new Date());
    appendToCallNotes(`Miranda read at ${stamp}`);
    onGoToNotes();
  }

  return (
    <div className="space-y-4">
      <section className={cardClass}>
        <ol className="space-y-3 text-lg leading-snug">
          {MIRANDA_WARNING.map((line, index) => (
            <li key={line} className="flex gap-3">
              <span className="w-5 shrink-0 font-semibold text-accent">{index + 1}.</span>
              <span>{line}</span>
            </li>
          ))}
        </ol>
      </section>
      <button type="button" onClick={markRead} className={`${primaryButtonClass} min-h-14 w-full text-base`}>
        Miranda Read
      </button>
    </div>
  );
}

/* -------------------------------- Directory ------------------------------- */

type Contact = { group: string; name: string; number: string; note?: string; id?: string };
type MyContact = { id: string; name: string; number: string; note: string; group?: string };

const MY_CONTACTS_KEY = "nrs_my_contacts";
const MY_SECTION = "My contacts";

function loadMyContacts(): MyContact[] {
  try {
    const parsed = JSON.parse(readStore(MY_CONTACTS_KEY) ?? "[]") as unknown;
    return Array.isArray(parsed) ? (parsed as MyContact[]) : [];
  } catch {
    return [];
  }
}

function telHref(number: string) {
  return `tel:${number.replace(/[^\d+]/g, "")}`;
}

function ContactRow({ contact, onDelete }: { contact: Contact; onDelete?: () => void }) {
  return (
    <li className="flex items-center gap-2 rounded-xl border border-border bg-surface p-3">
      <div className="min-w-0 flex-1">
        <p className="truncate text-base font-medium">{contact.name}</p>
        {contact.note ? <p className="truncate text-sm text-muted">{contact.note}</p> : null}
        <p className="font-mono text-sm text-muted">{contact.number}</p>
      </div>
      {onDelete ? (
        <ConfirmButton
          onConfirm={onDelete}
          label={`Delete ${contact.name}`}
          confirmLabel="Delete?"
          className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg px-1 text-sm font-semibold text-muted"
        >
          <Trash2 size={18} />
        </ConfirmButton>
      ) : null}
      <a href={telHref(contact.number)} aria-label={`Call ${contact.name}`} className="grid size-11 shrink-0 place-items-center rounded-lg bg-accent text-accent-fg">
        <Phone size={18} />
      </a>
    </li>
  );
}

/** Groups entries under section headings; headings match without regard to capital letters. */
function groupEntries<T extends { group: string }>(entries: T[]): [string, T[]][] {
  const map = new Map<string, { label: string; items: T[] }>();
  for (const entry of entries) {
    const label = entry.group.trim();
    const key = label.toLowerCase();
    const current = map.get(key);
    if (current) current.items.push(entry);
    else map.set(key, { label, items: [entry] });
  }
  return [...map.values()].map((value) => [value.label, value.items]);
}

export function DirectoryPage() {
  const [query, setQuery] = useState("");
  const [mine, setMine] = useState<MyContact[]>(loadMyContacts);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", number: "", note: "", group: "" });

  const needle = query.trim().toLowerCase();
  const sections = useMemo(() => {
    const all: Contact[] = [
      ...(directoryData as Contact[]),
      ...mine.map((item) => ({ ...item, group: item.group?.trim() || MY_SECTION })),
    ];
    const shown = all.filter(
      (contact) => !needle || [contact.name, contact.number, contact.group, contact.note ?? ""].join(" ").toLowerCase().includes(needle),
    );
    return groupEntries(shown);
  }, [needle, mine]);
  const sectionNames = useMemo(
    () => [...new Set([...(directoryData as Contact[]).map((item) => item.group), ...mine.map((item) => item.group?.trim() ?? "").filter(Boolean)])],
    [mine],
  );

  function saveMine(next: MyContact[]) {
    setMine(next);
    writeStore(MY_CONTACTS_KEY, JSON.stringify(next));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form.name.trim() || !form.number.trim()) return;
    saveMine([
      ...mine,
      { id: String(Date.now()), name: form.name.trim(), number: form.number.trim(), note: form.note.trim(), group: form.group.trim() },
    ]);
    setForm({ name: "", number: "", note: "", group: "" });
    setAdding(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name, number, or section"
          aria-label="Search directory"
          className={inputClass}
          autoComplete="off"
        />
        <button type="button" onClick={() => setAdding((value) => !value)} className={`${primaryButtonClass} shrink-0`}>
          {adding ? "Cancel" : "Add"}
        </button>
      </div>

      {adding ? (
        <form onSubmit={submit} className={`${cardClass} space-y-2`}>
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name" aria-label="Name" required className={inputClass} />
          <input value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} placeholder="Phone number" aria-label="Phone number" type="tel" required className={inputClass} />
          <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Note (optional)" aria-label="Note" className={inputClass} />
          <input
            value={form.group}
            onChange={(e) => setForm({ ...form, group: e.target.value })}
            placeholder="Section (optional), such as Dispatch"
            aria-label="Section"
            list="directory-sections"
            className={inputClass}
          />
          <datalist id="directory-sections">
            {sectionNames.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <button type="submit" className={primaryButtonClass}>
            Save contact
          </button>
        </form>
      ) : null}

      {sections.map(([group, contacts]) => (
        <section key={group.toLowerCase()}>
          <h3 className="mb-2 px-1 font-mono text-xs font-medium tracking-widest text-accent">{group.toUpperCase()}</h3>
          <ul className="space-y-2">
            {contacts.map((contact) => (
              <ContactRow
                key={contact.id ?? `${contact.group}-${contact.name}-${contact.number}`}
                contact={contact}
                onDelete={contact.id ? () => saveMine(mine.filter((item) => item.id !== contact.id)) : undefined}
              />
            ))}
          </ul>
        </section>
      ))}

      {sections.length === 0 && needle ? <p className="px-1 text-sm text-muted">No contacts match “{query}”.</p> : null}
      <p className="px-1 text-sm text-muted">Contacts you add stay on this device.</p>
    </div>
  );
}

/* -------------------------------- Templates ------------------------------- */

type Template = { group: string; title: string; body: string; id?: string };
type MyTemplate = { id: string; group: string; title: string; body: string };

const MY_TEMPLATES_KEY = "nrs_my_templates";

function loadMyTemplates(): MyTemplate[] {
  try {
    const parsed = JSON.parse(readStore(MY_TEMPLATES_KEY) ?? "[]") as unknown;
    return Array.isArray(parsed) ? (parsed as MyTemplate[]) : [];
  } catch {
    return [];
  }
}

export function TemplatesPage() {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [mine, setMine] = useState<MyTemplate[]>(loadMyTemplates);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ title: "", group: "", body: "" });

  const templates: Template[] = [
    ...(templateData as Template[]),
    ...mine.map((item) => ({ ...item, group: item.group.trim() || "My templates" })),
  ];
  const groupNames = [...new Set(templates.map((item) => item.group))];

  function saveMine(next: MyTemplate[]) {
    setMine(next);
    writeStore(MY_TEMPLATES_KEY, JSON.stringify(next));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form.title.trim() || !form.body.trim()) return;
    saveMine([...mine, { id: String(Date.now()), title: form.title.trim(), group: form.group.trim(), body: form.body }]);
    setForm({ title: "", group: "", body: "" });
    setAdding(false);
  }

  async function copy(key: string, body: string) {
    if (!(await copyText(body))) return;
    setCopied(key);
    window.setTimeout(() => setCopied(null), 1500);
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="px-1 text-sm text-muted">Tap a template to open it, then copy it into your report or notes.</p>
        <button type="button" onClick={() => setAdding((value) => !value)} className={`${primaryButtonClass} shrink-0`}>
          {adding ? "Cancel" : "Add"}
        </button>
      </div>

      {adding ? (
        <form onSubmit={submit} className={`${cardClass} space-y-2`}>
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Title" aria-label="Title" required className={inputClass} />
          <input
            value={form.group}
            onChange={(e) => setForm({ ...form, group: e.target.value })}
            placeholder="Section (optional), such as Narratives"
            aria-label="Section"
            list="template-sections"
            className={inputClass}
          />
          <datalist id="template-sections">
            {groupNames.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <textarea
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })}
            placeholder="Template text. Use [BRACKETS] for the parts to fill in."
            aria-label="Template text"
            rows={7}
            required
            className={`${inputClass} resize-y leading-relaxed`}
          />
          <button type="submit" className={primaryButtonClass}>
            Save template
          </button>
        </form>
      ) : null}

      <ul className="space-y-2">
        {templates.map((template) => {
          const key = template.id ?? `built-${template.title}`;
          const open = openKey === key;
          return (
            <li key={key} className="rounded-xl border border-border bg-surface">
              <button
                type="button"
                onClick={() => setOpenKey(open ? null : key)}
                aria-expanded={open}
                className="flex min-h-14 w-full flex-col items-start justify-center px-4 py-2 text-left"
              >
                <span className="font-mono text-[11px] tracking-widest text-accent">{template.group.toUpperCase()}</span>
                <span className="text-base font-medium">{template.title}</span>
              </button>
              {open ? (
                <div className="border-t border-border p-4">
                  <pre className="font-sans text-sm leading-relaxed whitespace-pre-wrap text-fg">{template.body}</pre>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => void copy(key, template.body)} className={primaryButtonClass}>
                      {copied === key ? <Check size={16} /> : <Copy size={16} />}
                      {copied === key ? "Copied" : "Copy"}
                    </button>
                    {template.id ? (
                      <ConfirmButton
                        onConfirm={() => saveMine(mine.filter((item) => item.id !== template.id))}
                        confirmLabel="Tap again to delete"
                        className={buttonClass}
                      >
                        <Trash2 size={16} /> Delete
                      </ConfirmButton>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="px-1 text-sm text-muted">Templates you add stay on this device.</p>
    </div>
  );
}

/* -------------------------------- Downloads ------------------------------- */

type DownloadItem = { file: string; title: string; size: number };

function formatSize(bytes: number) {
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function DownloadsPage() {
  const [items, setItems] = useState<DownloadItem[] | null>(null);
  const native = Capacitor.isNativePlatform();

  useEffect(() => {
    let cancel = false;
    fetch(new URL("downloads.json", document.baseURI))
      .then((response) => (response.ok ? (response.json() as Promise<DownloadItem[]>) : []))
      .then((list) => {
        if (!cancel) setItems(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (!cancel) setItems([]);
      });
    return () => {
      cancel = true;
    };
  }, []);

  if (items === null) return <p className="px-1 text-sm text-muted">Loading…</p>;

  if (items.length === 0) {
    return (
      <p className={`${cardClass} text-sm text-muted`}>
        No documents yet. Blank report forms will appear here once they are added to the app.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <p className="px-1 text-sm text-muted">
        {native
          ? "Documents open in your browser and need a connection. Save them to the device, then edit in Word."
          : "Tap Download to save a blank copy, then open it in Word to fill it out."}
      </p>
      <ul className="space-y-2">
        {items.map((item) => {
          const path = `downloads/${encodeURIComponent(item.file)}`;
          const href = native ? new URL(path, HOSTED_BASE_URL).href : new URL(path, document.baseURI).href;
          const extension = item.file.includes(".") ? item.file.split(".").pop()!.toUpperCase() : "FILE";
          return (
            <li key={item.file} className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-raised font-mono text-[11px] font-semibold text-accent">
                {extension}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-medium">{item.title}</p>
                <p className="text-sm text-muted">{formatSize(item.size)}</p>
              </div>
              <a
                href={href}
                download={item.file}
                target={native ? "_blank" : undefined}
                rel="noopener noreferrer"
                className={primaryButtonClass}
              >
                <Download size={16} /> Download
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ---------------------------------- Links --------------------------------- */

type LinkItem = { group: string; title: string; url: string; note?: string; id?: string };
type MyLink = { id: string; title: string; url: string; group?: string };

const MY_LINKS_KEY = "nrs_my_links";
const MY_LINKS_SECTION = "My links";

function loadMyLinks(): MyLink[] {
  try {
    const parsed = JSON.parse(readStore(MY_LINKS_KEY) ?? "[]") as unknown;
    return Array.isArray(parsed) ? (parsed as MyLink[]) : [];
  } catch {
    return [];
  }
}

/** Accepts "example.com" or a full address; only http(s) links are allowed. */
function normalizeUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.href;
  } catch {
    return null;
  }
}

function LinkRow({ title, url, note, onDelete }: { title: string; url: string; note?: string; onDelete?: () => void }) {
  return (
    <li className="flex items-center gap-2 rounded-xl border border-border bg-surface p-3">
      <a href={url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
        <span className="text-accent">
          <ExternalLink size={18} />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-base font-medium">{title}</span>
          <span className="block truncate text-sm text-muted">{note ?? url.replace(/^https?:\/\//, "")}</span>
        </span>
      </a>
      {onDelete ? (
        <ConfirmButton
          onConfirm={onDelete}
          label={`Delete ${title}`}
          confirmLabel="Delete?"
          className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg px-1 text-sm font-semibold text-muted"
        >
          <Trash2 size={18} />
        </ConfirmButton>
      ) : null}
    </li>
  );
}

export function LinksPage() {
  const [mine, setMine] = useState<MyLink[]>(loadMyLinks);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ title: "", url: "", group: "" });
  const [error, setError] = useState<string | null>(null);

  const sections = useMemo(
    () => groupEntries<LinkItem>([...(linkData as LinkItem[]), ...mine.map((item) => ({ ...item, group: item.group?.trim() || MY_LINKS_SECTION }))]),
    [mine],
  );
  const sectionNames = useMemo(
    () => [...new Set([...(linkData as LinkItem[]).map((item) => item.group), ...mine.map((item) => item.group?.trim() ?? "").filter(Boolean)])],
    [mine],
  );

  function saveMine(next: MyLink[]) {
    setMine(next);
    writeStore(MY_LINKS_KEY, JSON.stringify(next));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const url = normalizeUrl(form.url);
    if (!url) {
      setError("Enter a web address like example.com or https://example.com.");
      return;
    }
    const title = form.title.trim() || new URL(url).hostname.replace(/^www\./, "");
    saveMine([...mine, { id: String(Date.now()), title, url, group: form.group.trim() }]);
    setForm({ title: "", url: "", group: "" });
    setError(null);
    setAdding(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="px-1 text-sm text-muted">Links open in your browser and need a connection.</p>
        <button
          type="button"
          onClick={() => {
            setAdding((value) => !value);
            setError(null);
          }}
          className={`${primaryButtonClass} shrink-0`}
        >
          {adding ? "Cancel" : "Add"}
        </button>
      </div>

      {adding ? (
        <form onSubmit={submit} className={`${cardClass} space-y-2`}>
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Title (optional)" aria-label="Title" className={inputClass} />
          <input
            value={form.url}
            onChange={(e) => setForm({ ...form, url: e.target.value })}
            placeholder="Web address"
            aria-label="Web address"
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            required
            className={inputClass}
          />
          <input
            value={form.group}
            onChange={(e) => setForm({ ...form, group: e.target.value })}
            placeholder="Section (optional), such as Statutes"
            aria-label="Section"
            list="link-sections"
            className={inputClass}
          />
          <datalist id="link-sections">
            {sectionNames.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          {error ? <p className="text-sm text-cat-a">{error}</p> : null}
          <button type="submit" className={primaryButtonClass}>
            Save link
          </button>
        </form>
      ) : null}

      {sections.map(([group, links]) => (
        <section key={group.toLowerCase()}>
          <h3 className="mb-2 px-1 font-mono text-xs font-medium tracking-widest text-accent">{group.toUpperCase()}</h3>
          <ul className="space-y-2">
            {links.map((link) => (
              <LinkRow
                key={link.id ?? link.url}
                title={link.title}
                url={link.url}
                note={link.note}
                onDelete={link.id ? () => saveMine(mine.filter((item) => item.id !== link.id)) : undefined}
              />
            ))}
          </ul>
        </section>
      ))}
      <p className="px-1 text-sm text-muted">Links you add stay on this device.</p>
    </div>
  );
}

/* --------------------------------- Tutorial -------------------------------- */

export function TutorialPage({ onStart }: { onStart: () => void }) {
  const [done, setDone] = useState(false);

  function reset() {
    removeStore(TUTORIAL_SEEN_KEY);
    setDone(true);
  }

  return (
    <div className="space-y-3">
      <section className={cardClass}>
        <h3 className="text-base font-semibold">Tutorial</h3>
        <p className="mt-2 text-sm text-muted">A short walkthrough of the main buttons and the menu. You can open it again at any time.</p>
        <button type="button" onClick={onStart} className={`${primaryButtonClass} mt-3`}>
          Start tutorial
        </button>
        <button type="button" onClick={reset} className={`${buttonClass} mt-2`}>
          Reset tutorial
        </button>
        <p className="mt-2 text-xs text-muted">Reset makes the tutorial appear again the next time the app opens.</p>
        {done ? <p className="mt-2 text-sm text-accent">Tutorial reset.</p> : null}
      </section>
    </div>
  );
}
