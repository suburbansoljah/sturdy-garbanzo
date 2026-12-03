const DB_NAME = "NRS_Field_Reference_DB";
const DB_VERSION = 1;
const STORE_NAME = "statutes";

export type FieldEntry = {
  id?: number;
  code: string;
  category: string;
  title: string;
  level: string;
  summary: string;
  tags: string;
};

const SEED: FieldEntry[] = [
  {
    code: "NRS 331.140",
    category: "Parking & Capitol",
    title: "Protection of State Property / Capitol Police Authority",
    level: "Misdemeanor / Administrative",
    summary:
      "Establishes authority for Capitol Police and enforcement of rules/regulations governing state buildings, grounds, and parking facilities.",
    tags: "capitol police, state property, buildings, grounds, administrative",
  },
  {
    code: "NRS 482.275",
    category: "Plates & Reg",
    title: "Display of License Plates (Front & Rear / Legibility)",
    level: "Civil Infraction / Misdemeanor",
    summary:
      "Plates must be securely fastened horizontally (front and rear if two issued), clearly visible, free from foreign materials, and unobstructed by frames or covers.",
    tags: "license plate, front plate, obstructed, cover, frame, display, tags",
  },
  {
    code: "NRS 176A.500",
    category: "Supervision",
    title: "Authority of Parole and Probation Officer to Arrest / Detain",
    level: "Statutory Authority",
    summary:
      "Authorizes P&P officers to arrest a probationer without a warrant if there is probable cause to believe the probationer has violated a condition of probation.",
    tags: "parole, probation, violation, warrantless arrest, p&p, hold",
  },
  {
    code: "NRS 213.151",
    category: "Supervision",
    title: "Arrest of Alleged Parole Violator",
    level: "Statutory Authority",
    summary:
      "Authorizes any parole and probation officer or peace officer to arrest an alleged parole violator upon written order or probable cause of violation.",
    tags: "parolee, violator, retake, warrant, supervision, p&p",
  },
];

export const FIELD_CATEGORIES = [
  "Traffic",
  "Parking & Capitol",
  "Plates & Reg",
  "Criminal",
  "Supervision",
] as const;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id", autoIncrement: true });
        store.createIndex("code", "code", { unique: false });
        store.createIndex("category", "category", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function initFieldDb(): Promise<void> {
  const db = await openDB();
  const count = await new Promise<number>((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).count();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  if (count > 0) {
    db.close();
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    SEED.forEach((item) => store.add(item));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function listFieldEntries(): Promise<FieldEntry[]> {
  const db = await openDB();
  const rows = await new Promise<FieldEntry[]>((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result as FieldEntry[]);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return rows.sort((a, b) => a.code.localeCompare(b.code));
}

export async function saveFieldEntry(entry: FieldEntry): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const store = db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME);
    const payload = {
      code: entry.code.trim(),
      category: normalizeCategory(entry.category),
      title: entry.title.trim(),
      level: entry.level.trim() || "Unspecified",
      summary: entry.summary.trim(),
      tags: entry.tags.trim(),
      ...(entry.id ? { id: entry.id } : {}),
    };
    const request = entry.id ? store.put(payload) : store.add(payload);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  db.close();
}

export async function deleteFieldEntry(id: number): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  db.close();
}

export function normalizeCategory(raw: string) {
  const value = raw.trim().toLowerCase();
  if (!value) return "Traffic";
  if (value.includes("park") || value.includes("capitol") || value.includes("331")) return "Parking & Capitol";
  if (value.includes("plate") || value.includes("reg") || value.includes("482")) return "Plates & Reg";
  if (value.includes("crim") || value.includes("193") || value.includes("207") || value.includes("felon") || value.includes("misd")) {
    return "Criminal";
  }
  if (
    value.includes("superv") ||
    value.includes("parole") ||
    value.includes("probation") ||
    value.includes("p&p") ||
    value.includes("176a") ||
    value.includes("213")
  ) {
    return "Supervision";
  }
  if (value.includes("traffic") || value.includes("484")) return "Traffic";
  return "Traffic";
}

function mapFlexibleObject(obj: Record<string, unknown>): FieldEntry {
  const lower: Record<string, string> = {};
  Object.keys(obj).forEach((key) => {
    const value = obj[key];
    lower[key.trim().toLowerCase()] = value == null ? "" : String(value);
  });
  return {
    code: lower.code || lower.nrs || lower.citation || lower["nrs citation"] || lower.statute || "",
    category: lower.category || lower.section || lower.chapter || "Traffic",
    title: lower.title || lower.offense || lower.description || lower.violation || "",
    level: lower.level || lower.penalty || lower.severity || lower.class || "Unspecified",
    summary: lower.summary || lower.elements || lower.notes || lower["field notes"] || lower.details || "",
    tags: lower.tags || lower.keywords || "",
  };
}

function parseCSVRecords(csvText: string): FieldEntry[] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const char = csvText[i];
    const next = csvText[i + 1];
    if (inQuotes) {
      if (char === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        currentField += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      currentRow.push(currentField);
      currentField = "";
    } else if (char === "\r" && next === "\n") {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = "";
      i += 1;
    } else if (char === "\n" || char === "\r") {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = "";
    } else {
      currentField += char;
    }
  }
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  const filled = rows.filter((row) => row.some((cell) => cell.trim() !== ""));
  if (filled.length < 2) return [];
  const headers = filled[0].map((header) => header.trim().toLowerCase());
  const records: FieldEntry[] = [];
  for (let index = 1; index < filled.length; index += 1) {
    const rowObj: Record<string, string> = {};
    headers.forEach((header, cell) => {
      rowObj[header] = filled[index][cell] || "";
    });
    const mapped = mapFlexibleObject(rowObj);
    if (mapped.code && mapped.title) records.push(mapped);
  }
  return records;
}

export async function importFieldFile(name: string, text: string) {
  let records: FieldEntry[] = [];
  const lower = name.toLowerCase();
  if (lower.endsWith(".json")) {
    const json: unknown = JSON.parse(text);
    if (!Array.isArray(json)) throw new Error("JSON root must be an array of statute objects.");
    records = json.map((item) => mapFlexibleObject(item as Record<string, unknown>));
  } else if (lower.endsWith(".csv")) {
    records = parseCSVRecords(text);
  } else {
    throw new Error("Use a .csv or .json file.");
  }
  records = records.filter((item) => item.code.trim() && item.title.trim());
  if (records.length === 0) {
    throw new Error("No valid rows. Headers need code, category, title, level, summary, tags.");
  }

  const existing = await listFieldEntries();
  const codeMap = new Map(existing.map((item) => [item.code.trim().toUpperCase(), item.id]));
  const db = await openDB();
  const result = await new Promise<{ added: number; updated: number }>((resolve, reject) => {
    const store = db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME);
    let added = 0;
    let updated = 0;
    records.forEach((record) => {
      const payload: FieldEntry = {
        code: record.code.trim(),
        category: normalizeCategory(record.category),
        title: record.title.trim(),
        level: (record.level || "Unspecified").trim(),
        summary: (record.summary || "").trim(),
        tags: (record.tags || "").trim(),
      };
      const id = codeMap.get(payload.code.toUpperCase());
      if (id) {
        payload.id = id;
        store.put(payload);
        updated += 1;
      } else {
        store.add(payload);
        added += 1;
      }
    });
    const tx = store.transaction;
    tx.oncomplete = () => resolve({ added, updated });
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return result;
}

export function fieldTemplateCsv() {
  return [
    "code,category,title,level,summary,tags",
    'NRS 484B.250,Traffic,Obedience to Official Traffic-Control Devices,Civil Infraction,"Driver of any vehicle shall obey the instructions of any official traffic-control device applicable thereto placed in accordance with chapters 484A to 484E, inclusive, of NRS.","red light, traffic signal, sign, traffic control"',
    'NRS 331.145,Parking & Capitol,Unlawful Parking on State Grounds,Administrative / Misdemeanor,"Prohibits unauthorized parking, blocking state fleet stalls, or parking in reserved state employee zones without a valid Capitol Police permit.","capitol grounds, permit, reserved stall, state vehicle"',
    'NRS 482.205,Plates & Reg,Registration Required for Certain Vehicles,Civil Infraction / Misdemeanor,"Every owner of a motor vehicle, trailer, or semitrailer intended to be operated upon any highway in this State shall apply to the Department for registration.","unregistered, dmv, registration, no plates"',
    "",
  ].join("\n");
}
