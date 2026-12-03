const DB_NAME = 'NRS_Field_Reference_DB';
const DB_VERSION = 1;
const STORE_NAME = 'statutes';

const SEED_STATUTES = [
    {
        code: 'NRS 331.140',
        category: 'Parking & Capitol',
        title: 'Protection of State Property / Capitol Police Authority',
        level: 'Misdemeanor / Administrative',
        summary: 'Establishes authority for Capitol Police and enforcement of rules/regulations governing state buildings, grounds, and parking facilities.',
        tags: 'capitol police, state property, buildings, grounds, administrative'
    },
    {
        code: 'NRS 484B.467',
        category: 'Parking & Capitol',
        title: 'Parking Space Designated for Persons with Disabilities',
        level: 'Misdemeanor / Civil Penalty',
        summary: 'Prohibits stopping, standing, or parking in spaces designated for persons with disabilities unless displaying a valid special plate, placard, or permit. Applies to public and private off-street parking.',
        tags: 'handicapped, disability, placard, parking, accessible, stall'
    },
    {
        code: 'NRS 484B.450',
        category: 'Parking & Capitol',
        title: 'Stopping, Standing or Parking Prohibited in Specified Places',
        level: 'Civil Infraction',
        summary: 'Prohibits parking on sidewalks, in front of public/private driveways, within intersections, within 15 feet of a fire hydrant, on crosswalks, or within 20 feet of a crosswalk at an intersection.',
        tags: 'fire hydrant, sidewalk, crosswalk, driveway, red zone, no parking'
    },
    {
        code: 'NRS 484B.600',
        category: 'Traffic',
        title: 'Basic Rule & Reasonable and Proper Speed',
        level: 'Civil Infraction',
        summary: 'Driving at a speed greater than is reasonable or proper, having due regard for traffic, surface, and width of the highway, weather, and other conditions.',
        tags: 'speeding, basic rule, weather, reckless, conditions'
    },
    {
        code: 'NRS 484B.257',
        category: 'Traffic',
        title: 'Vehicle Entering Highway from Private Way or Driveway',
        level: 'Civil Infraction',
        summary: 'Driver about to enter or cross a highway from a private road, driveway, alley, or building shall yield the right-of-way to all traffic approaching on the highway.',
        tags: 'yield, driveway, alley, right of way, emerging'
    },
    {
        code: 'NRS 484C.110',
        category: 'Traffic',
        title: 'Unlawful Acts: Driving Under the Influence (DUI)',
        level: 'Misdemeanor / Felony (3rd+)',
        summary: 'Unlawful to drive or be in actual physical control of a vehicle while under the influence of intoxicating liquor/controlled substance, or with BAC >= 0.08.',
        tags: 'dui, dwi, alcohol, impairment, actual physical control, bac, 0.08'
    },
    {
        code: 'NRS 482.275',
        category: 'Plates & Reg',
        title: 'Display of License Plates (Front & Rear / Legibility)',
        level: 'Civil Infraction / Misdemeanor',
        summary: 'Plates must be securely fastened horizontally (front and rear if two issued), clearly visible, free from foreign materials, and unobstructed by frames or covers.',
        tags: 'license plate, front plate, obstructed, cover, frame, display, tags'
    },
    {
        code: 'NRS 482.545',
        category: 'Plates & Reg',
        title: 'Certain Unlawful Acts: Fictitious / Switched Plates & Unregistered Vehicle',
        level: 'Misdemeanor',
        summary: 'Unlawful to operate an unregistered vehicle, display a cancelled/revoked/suspended registration, or display plates belonging to another vehicle.',
        tags: 'switched plates, fictitious, unregistered, expired, suspended registration'
    },
    {
        code: 'NRS 199.280',
        category: 'Criminal',
        title: 'Resisting, Delaying or Obstructing Public Officer',
        level: 'Misdemeanor (Gross/Felony if weapon)',
        summary: 'Willfully resisting, delaying, or obstructing a public officer in discharging or attempting to discharge any legal duty of office.',
        tags: 'obstruct, delay, resist, interfering, officer'
    },
    {
        code: 'NRS 207.200',
        category: 'Criminal',
        title: 'Unlawful Trespass Upon Land or Building',
        level: 'Misdemeanor',
        summary: 'Going upon land or into any building of another with intent to vex/annoy, or willfully remaining after having been warned by the owner or occupant to depart.',
        tags: 'trespass, warning, refuse to leave, property, building'
    },
    {
        code: 'NRS 176A.500',
        category: 'Supervision',
        title: 'Authority of Parole and Probation Officer to Arrest / Detain',
        level: 'Statutory Authority',
        summary: 'Authorizes P&P officers to arrest a probationer without a warrant if there is probable cause to believe the probationer has violated a condition of probation.',
        tags: 'parole, probation, violation, warrantless arrest, p&p, hold'
    },
    {
        code: 'NRS 213.151',
        category: 'Supervision',
        title: 'Arrest of Alleged Parole Violator',
        level: 'Statutory Authority',
        summary: 'Authorizes any parole and probation officer or peace officer to arrest an alleged parole violator upon written order or probable cause of violation.',
        tags: 'parolee, violator, retake, warrant, supervision, p&p'
    }
];

function openDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                const store = db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
                store.createIndex('code', 'code', { unique: false });
                store.createIndex('category', 'category', { unique: false });
            }
        };

        request.onsuccess = (event) => resolve(event.target.result);
        request.onerror = (event) => reject(event.target.error);
    });
}

async function initDatabase() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const countReq = store.count();

        countReq.onsuccess = async () => {
            if (countReq.result === 0) {
                const writeTx = db.transaction(STORE_NAME, 'readwrite');
                const writeStore = writeTx.objectStore(STORE_NAME);
                SEED_STATUTES.forEach(item => writeStore.add(item));
                writeTx.oncomplete = () => resolve(true);
                writeTx.onerror = (e) => reject(e.target.error);
            } else {
                resolve(false);
            }
        };
        countReq.onerror = (e) => reject(e.target.error);
    });
}

async function getAllStatutes() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = (e) => reject(e.target.error);
    });
}

async function saveStatute(statute) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = statute.id ? store.put(statute) : store.add(statute);
        req.onsuccess = () => resolve(req.result);
        req.onerror = (e) => reject(e.target.error);
    });
}

async function bulkImportStatutes(records) {
    const existing = await getAllStatutes();
    const codeMap = new Map();
    existing.forEach(item => {
        if (item.code) codeMap.set(item.code.trim().toUpperCase(), item.id);
    });

    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        let added = 0;
        let updated = 0;

        records.forEach(rec => {
            const cleanCode = (rec.code || '').trim();
            const cleanTitle = (rec.title || '').trim();
            if (!cleanCode || !cleanTitle) return;

            const normalizedKey = cleanCode.toUpperCase();
            const payload = {
                code: cleanCode,
                category: normalizeCategory(rec.category),
                title: cleanTitle,
                level: (rec.level || 'Unspecified').trim(),
                summary: (rec.summary || '').trim(),
                tags: (rec.tags || '').trim()
            };

            if (codeMap.has(normalizedKey)) {
                payload.id = codeMap.get(normalizedKey);
                store.put(payload);
                updated++;
            } else {
                store.add(payload);
                added++;
            }
        });

        tx.oncomplete = () => resolve({ added, updated });
        tx.onerror = (e) => reject(e.target.error);
    });
}

function normalizeCategory(rawCat) {
    if (!rawCat) return 'Traffic';
    const c = rawCat.trim().toLowerCase();
    if (c.includes('park') || c.includes('capitol') || c.includes('331')) return 'Parking & Capitol';
    if (c.includes('plate') || c.includes('reg') || c.includes('482')) return 'Plates & Reg';
    if (c.includes('crim') || c.includes('193') || c.includes('207') || c.includes('felon') || c.includes('misd')) return 'Criminal';
    if (c.includes('superv') || c.includes('parole') || c.includes('probation') || c.includes('p&p') || c.includes('176a') || c.includes('213')) return 'Supervision';
    if (c.includes('traffic') || c.includes('484')) return 'Traffic';
    return 'Traffic';
}

async function deleteStatute(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(id);
        req.onsuccess = () => resolve();
        req.onerror = (e) => reject(e.target.error);
    });
}
