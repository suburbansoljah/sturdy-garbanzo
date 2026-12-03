let allStatutes = [];
let activeCategory = 'ALL';
let searchQuery = '';

document.addEventListener('DOMContentLoaded', async () => {
    registerServiceWorker();
    updateNetworkStatus();
    window.addEventListener('online', updateNetworkStatus);
    window.addEventListener('offline', updateNetworkStatus);

    const dbStatusEl = document.getElementById('dbStatus');
    try {
        await initDatabase();
        allStatutes = await getAllStatutes();
        dbStatusEl.textContent = `Offline DB Ready (${allStatutes.length})`;
        renderStatutes();
    } catch (err) {
        console.error('IndexedDB Error:', err);
        dbStatusEl.textContent = 'DB Error';
        dbStatusEl.className = 'badge badge-offline';
    }

    setupEventListeners();
});

function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js')
            .then(reg => console.log('Service Worker registered:', reg.scope))
            .catch(err => console.warn('Service Worker registration failed:', err));
    }
}

function updateNetworkStatus() {
    const el = document.getElementById('networkStatus');
    if (navigator.onLine) {
        el.textContent = 'Online';
        el.className = 'badge badge-online';
    } else {
        el.textContent = 'Offline Mode';
        el.className = 'badge badge-offline';
    }
}

function showBanner(message, isError = false) {
    const banner = document.getElementById('importBanner');
    banner.textContent = message;
    banner.className = isError ? 'banner error' : 'banner';
    banner.hidden = false;
    setTimeout(() => {
        banner.hidden = true;
    }, 6000);
}

function setupEventListeners() {
    const searchInput = document.getElementById('searchInput');
    const clearBtn = document.getElementById('clearSearch');

    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.trim().toLowerCase();
        clearBtn.hidden = searchQuery.length === 0;
        renderStatutes();
    });

    clearBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearBtn.hidden = true;
        searchInput.focus();
        renderStatutes();
    });

    document.querySelectorAll('.tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            activeCategory = tab.dataset.category;
            renderStatutes();
        });
    });

    // Bulk CSV / JSON Import
    const importBtn = document.getElementById('importBtn');
    const importFileInput = document.getElementById('importFileInput');

    importBtn.addEventListener('click', () => {
        importFileInput.value = '';
        importFileInput.click();
    });

    importFileInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        try {
            const text = await file.text();
            let parsedRecords = [];

            if (file.name.toLowerCase().endsWith('.json')) {
                const json = JSON.parse(text);
                if (!Array.isArray(json)) throw new Error('JSON root must be an array of statute objects.');
                parsedRecords = json.map(mapFlexibleObject);
            } else if (file.name.toLowerCase().endsWith('.csv')) {
                parsedRecords = parseCSVRecords(text);
            } else {
                throw new Error('Unsupported file type. Please select a .csv or .json file.');
            }

            if (parsedRecords.length === 0) {
                showBanner('No valid NRS records found in file. Check column headers (code, category, title, level, summary, tags).', true);
                return;
            }

            const result = await bulkImportStatutes(parsedRecords);
            allStatutes = await getAllStatutes();
            document.getElementById('dbStatus').textContent = `Offline DB Ready (${allStatutes.length})`;
            renderStatutes();
            showBanner(`Import complete: ${result.added} new statutes added, ${result.updated} existing statutes updated.`);
        } catch (err) {
            console.error('Import error:', err);
            showBanner(`Import failed: ${err.message}`, true);
        }
    });

    // Modal controls
    const modal = document.getElementById('statuteModal');
    document.getElementById('addStatuteBtn').addEventListener('click', () => openModal());
    document.getElementById('closeModal').addEventListener('click', () => modal.hidden = true);
    document.getElementById('cancelModal').addEventListener('click', () => modal.hidden = true);

    document.getElementById('statuteForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const idVal = document.getElementById('entryId').value;
        const entry = {
            code: document.getElementById('nrsCode').value.trim(),
            category: document.getElementById('nrsCategory').value,
            title: document.getElementById('nrsTitle').value.trim(),
            level: document.getElementById('nrsLevel').value.trim() || 'Unspecified',
            summary: document.getElementById('nrsSummary').value.trim(),
            tags: document.getElementById('nrsTags').value.trim()
        };
        if (idVal) entry.id = Number(idVal);

        await saveStatute(entry);
        allStatutes = await getAllStatutes();
        document.getElementById('dbStatus').textContent = `Offline DB Ready (${allStatutes.length})`;
        modal.hidden = true;
        renderStatutes();
    });

    document.getElementById('exportJsonBtn').addEventListener('click', () => {
        const exportPayload = allStatutes.map(({ id, ...rest }) => rest);
        const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `nrs_field_db_${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
    });
}

function mapFlexibleObject(obj) {
    const lowerMap = {};
    Object.keys(obj || {}).forEach(k => {
        lowerMap[k.trim().toLowerCase()] = obj[k];
    });
    return {
        code: lowerMap.code || lowerMap.nrs || lowerMap.citation || lowerMap['nrs citation'] || lowerMap.statute || '',
        category: lowerMap.category || lowerMap.section || lowerMap.chapter || 'Traffic',
        title: lowerMap.title || lowerMap.offense || lowerMap.description || lowerMap.violation || '',
        level: lowerMap.level || lowerMap.penalty || lowerMap.severity || lowerMap.class || 'Unspecified',
        summary: lowerMap.summary || lowerMap.elements || lowerMap.notes || lowerMap['field notes'] || lowerMap.details || '',
        tags: lowerMap.tags || lowerMap.keywords || ''
    };
}

function parseCSVRecords(csvText) {
    const rows = [];
    let currentRow = [];
    let currentField = '';
    let inQuotes = false;

    for (let i = 0; i < csvText.length; i++) {
        const char = csvText[i];
        const nextChar = csvText[i + 1];

        if (inQuotes) {
            if (char === '"' && nextChar === '"') {
                currentField += '"';
                i++;
            } else if (char === '"') {
                inQuotes = false;
            } else {
                currentField += char;
            }
        } else {
            if (char === '"') {
                inQuotes = true;
            } else if (char === ',') {
                currentRow.push(currentField);
                currentField = '';
            } else if (char === '\r' && nextChar === '\n') {
                currentRow.push(currentField);
                rows.push(currentRow);
                currentRow = [];
                currentField = '';
                i++;
            } else if (char === '\n' || char === '\r') {
                currentRow.push(currentField);
                rows.push(currentRow);
                currentRow = [];
                currentField = '';
            } else {
                currentField += char;
            }
        }
    }
    if (currentField.length > 0 || currentRow.length > 0) {
        currentRow.push(currentField);
        rows.push(currentRow);
    }

    const nonEmptyRows = rows.filter(r => r.some(cell => cell.trim() !== ''));
    if (nonEmptyRows.length < 2) return [];

    const headers = nonEmptyRows[0].map(h => h.trim().toLowerCase());
    const records = [];

    for (let r = 1; r < nonEmptyRows.length; r++) {
        const rowObj = {};
        headers.forEach((h, idx) => {
            rowObj[h] = nonEmptyRows[r][idx] || '';
        });
        const mapped = mapFlexibleObject(rowObj);
        if (mapped.code && mapped.title) {
            records.push(mapped);
        }
    }
    return records;
}

function openModal(statute = null) {
    const modal = document.getElementById('statuteModal');
    document.getElementById('modalTitle').textContent = statute ? 'Edit NRS Entry' : 'Add NRS Entry';
    document.getElementById('entryId').value = statute ? statute.id : '';
    document.getElementById('nrsCode').value = statute ? statute.code : '';
    document.getElementById('nrsCategory').value = statute ? statute.category : 'Traffic';
    document.getElementById('nrsTitle').value = statute ? statute.title : '';
    document.getElementById('nrsLevel').value = statute ? statute.level : '';
    document.getElementById('nrsSummary').value = statute ? statute.summary : '';
    document.getElementById('nrsTags').value = statute ? statute.tags : '';
    modal.hidden = false;
}

function renderStatutes() {
    const listEl = document.getElementById('statuteList');
    const countEl = document.getElementById('resultCount');

    const filtered = allStatutes.filter(item => {
        const matchesCategory = activeCategory === 'ALL' || item.category === activeCategory;
        if (!matchesCategory) return false;
        if (!searchQuery) return true;

        const haystack = `${item.code} ${item.title} ${item.summary} ${item.tags} ${item.level}`.toLowerCase();
        return searchQuery.split(/\s+/).every(term => haystack.includes(term));
    });

    countEl.textContent = `Showing ${filtered.length} of ${allStatutes.length} statutes`;

    if (filtered.length === 0) {
        listEl.innerHTML = `<div class="statute-card"><p class="card-summary">No matching NRS entries found. Click <strong>+ Add NRS</strong> or <strong>Import CSV/JSON</strong> to add statutes to your offline database.</p></div>`;
        return;
    }

    listEl.innerHTML = filtered.map(item => `
        <article class="statute-card">
            <div class="card-header">
                <span class="nrs-code">${escapeHtml(item.code)}</span>
                <div class="card-meta">
                    <span class="pill">${escapeHtml(item.category)}</span>
                    <span class="pill pill-level">${escapeHtml(item.level)}</span>
                </div>
            </div>
            <h2 class="card-title">${escapeHtml(item.title)}</h2>
            <p class="card-summary">${escapeHtml(item.summary)}</p>
            <div class="card-footer">
                <span>Keywords: ${escapeHtml(item.tags || 'None')}</span>
                <div class="card-actions">
                    <button onclick="copyCitation('${escapeHtml(item.code)} - ${escapeHtml(item.title)}')">Copy</button>
                    <button onclick="editEntry(${item.id})">Edit</button>
                    <button class="delete-btn" onclick="removeEntry(${item.id})">Delete</button>
                </div>
            </div>
        </article>
    `).join('');
}

window.copyCitation = (text) => {
    navigator.clipboard.writeText(text);
};

window.editEntry = (id) => {
    const item = allStatutes.find(s => s.id === id);
    if (item) openModal(item);
};

window.removeEntry = async (id) => {
    if (confirm('Remove this statute from your local offline database?')) {
        await deleteStatute(id);
        allStatutes = await getAllStatutes();
        document.getElementById('dbStatus').textContent = `Offline DB Ready (${allStatutes.length})`;
        renderStatutes();
    }
};

function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
