
// --- AUTHENTICATION ---
function checkAuth() {
    if (sessionStorage.getItem('suspension_auth') === 'true') {
        document.getElementById('loginScreen').classList.add('hidden');
    } else if (sessionStorage.getItem('suspension_readonly') === 'true') {
        document.getElementById('loginScreen').classList.add('hidden');
        document.body.classList.add('read-only');
    }
}
document.addEventListener("DOMContentLoaded", checkAuth);

function login() {
    const pw = document.getElementById('pwInput').value;
    if (pw === 'suspension') {
        sessionStorage.setItem('suspension_auth', 'true');
        sessionStorage.setItem('suspension_pw', pw);
        sessionStorage.removeItem('suspension_readonly');
        document.getElementById('loginScreen').classList.add('hidden');
        document.body.classList.remove('read-only');
        document.getElementById('loginError').style.display = 'none';
    } else {
        document.getElementById('loginError').style.display = 'block';
    }
}

function continueReadOnly() {
    sessionStorage.setItem('suspension_readonly', 'true');
    sessionStorage.removeItem('suspension_auth');
    sessionStorage.removeItem('suspension_pw');
    document.getElementById('loginScreen').classList.add('hidden');
    document.body.classList.add('read-only');
    document.getElementById('loginError').style.display = 'none';
}

const SUPABASE_URL = 'https://dxxizztzvwnlwruxwmrw.supabase.co/rest/v1';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImR4eGl6enR6dndubHdydXh3bXJ3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAxODY1NjcsImV4cCI6MjEwNTc2MjU2N30.0-zKgzFWCqCXyhb7uCv1IGQtvzuWRoRrJ7ja6QbDCsQ';

function getAuthHeaders() {
    return {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=representation'
    };
}

let bauteileData = [];
let bauteileColumns = [];
let supabaseBauteileColumns = [];
let collapsedBaugruppen = new Set();
try {
    let savedCollapsed = JSON.parse(localStorage.getItem('collapsed_baugruppen') || '[]');
    if (Array.isArray(savedCollapsed)) collapsedBaugruppen = new Set(savedCollapsed);
} catch (e) {}

function saveCollapsedBaugruppen() {
    try {
        localStorage.setItem('collapsed_baugruppen', JSON.stringify([...collapsedBaugruppen]));
    } catch (e) {}
}

window.toggleBaugruppe = function(groupName) {
    if (collapsedBaugruppen.has(groupName)) {
        collapsedBaugruppen.delete(groupName);
    } else {
        collapsedBaugruppen.add(groupName);
    }
    saveCollapsedBaugruppen();
    updateToggleAllGroupsBtn();
    filterBauteile();
};

window.toggleAllBaugruppen = function() {
    const allGroups = [...new Set(bauteileData.map(b => b["Baugruppe"] || 'Sonstiges'))];
    const allCollapsed = allGroups.length > 0 && allGroups.every(g => collapsedBaugruppen.has(g));
    if (allCollapsed) {
        collapsedBaugruppen.clear();
    } else {
        allGroups.forEach(g => collapsedBaugruppen.add(g));
    }
    saveCollapsedBaugruppen();
    updateToggleAllGroupsBtn();
    filterBauteile();
};

function updateToggleAllGroupsBtn() {
    const btn = document.getElementById('toggleAllGroupsBtn');
    if (!btn) return;
    const allGroups = [...new Set(bauteileData.map(b => b["Baugruppe"] || 'Sonstiges'))];
    const allCollapsed = allGroups.length > 0 && allGroups.every(g => collapsedBaugruppen.has(g));
    if (allCollapsed) {
        btn.innerHTML = `<i class="fa-solid fa-expand"></i> Alle aufklappen`;
    } else {
        btn.innerHTML = `<i class="fa-solid fa-compress"></i> Alle zuklappen`;
    }
}
let lieferantenData = [];
let lieferantenColumns = [];
let supabaseLieferantenColumns = [];
let currentSponsorFilter = 'all';
let currentBauteilQuickFilter = 'all';
let currentBauteilOwnerFilter = '';
let normteileData = [];
let normteileColumns = [];
let supabaseNormteileColumns = [];
let cfgCarrierId = null;
let serverBaseline = {
    bauteile: new Map(),
    lieferanten: new Map(),
    normteile: new Map()
};
let explicitDeletedIds = {
    bauteile: new Set(),
    lieferanten: new Set(),
    normteile: new Set()
};

window.setBauteilQuickFilter = function(filter) {
    currentBauteilQuickFilter = filter || 'all';
    const map = {
        all: 'filterPartAll',
        crit: 'filterPartCrit',
        cad: 'filterPartCad',
        order: 'filterPartOrder',
        prod: 'filterPartProd',
        done: 'filterPartDone'
    };
    const pillsContainer = document.getElementById('bauteileFilterPills');
    if (pillsContainer) {
        pillsContainer.querySelectorAll('.pill-btn').forEach(b => b.classList.remove('active'));
    }
    const activeBtn = document.getElementById(map[currentBauteilQuickFilter]);
    if (activeBtn) activeBtn.classList.add('active');
    filterBauteile();
};

window.setBauteilOwnerFilter = function(owner) {
    currentBauteilOwnerFilter = owner || '';
    filterBauteile();
};

function updateBauteileOwnerSuggestions() {
    const sel = document.getElementById('bauteileOwnerFilter');
    if (!sel) return;
    const owners = [...new Set(bauteileData.map(b => (b['Verantwortlich'] || '').trim()).filter(v => v !== ''))].sort((a, b) => a.localeCompare(b));
    let html = `<option value="">👤 Alle Personen</option>`;
    owners.forEach(o => {
        html += `<option value="${o.replace(/"/g, '&quot;')}" ${currentBauteilOwnerFilter === o ? 'selected' : ''}>👤 ${o}</option>`;
    });
    sel.innerHTML = html;
}

function updateMaterialSuggestions() {
    const dl = document.getElementById('materialList');
    if (!dl) return;
    const materials = [...new Set(
        bauteileData.map(b => (b['Material'] || '').trim()).filter(v => v !== '')
    )].sort((a, b) => a.localeCompare(b));
    dl.innerHTML = materials.map(m => `<option value="${m.replace(/"/g, '&quot;')}">`).join('');
}

function stripBauteilNotizenMeta(notes) {
    return (notes || '')
        .replace(/<!--cfg:.*?-->/g, '')
        .replace(/<!--fixliefer:.*?-->/g, '')
        .replace(/<!--material:.*?-->/g, '')
        .trim();
}

function isBauteilDateCol(col) {
    let lc = col.toLowerCase();
    return lc.includes('(datum)') || lc.includes('date') || lc.includes('deadline') || lc.includes('lieferdatum') || lc.includes('abschickdatum');
}

// Helper to reliably normalize sponsor season status
function normalizeSaisonStatus(val) {
    if (val === undefined || val === null) return 'Offen';
    let s = String(val).trim().toLowerCase();
    if (!s || s === 'offen' || s === 'open' || s === 'false') return 'Offen';
    if (s === 'bestätigt' || s === 'bestaetigt' || s === 'true' || s === 'confirmed') return 'Bestätigt';
    if (s === 'angefragt') return 'Angefragt';
    if (s === 'abgesagt') return 'Abgesagt';
    return 'Offen';
}

// Load target date from local storage or default (cloud config overrides on loadData)
let savedDate = localStorage.getItem('suspension_target_date') || '2027-04-01';
let targetDate = new Date(savedDate);
if (isNaN(targetDate.getTime())) {
    savedDate = '2027-04-01';
    targetDate = new Date(savedDate);
    localStorage.setItem('suspension_target_date', savedDate);
}

let savedDFDate = localStorage.getItem('suspension_df_date') || '2025-12-24';
let dfDateGlobal = new Date(savedDFDate);
if (isNaN(dfDateGlobal.getTime())) {
    savedDFDate = '2025-12-24';
    dfDateGlobal = new Date(savedDFDate);
    localStorage.setItem('suspension_df_date', savedDFDate);
}

// Set initial value in HTML
document.addEventListener("DOMContentLoaded", () => {
    let input = document.getElementById('targetDateInput');
    if (input) input.value = savedDate;
    let dfInput = document.getElementById('designFreezeDateInput');
    if (dfInput) dfInput.value = savedDFDate;
});

async function syncCloudConfigDates() {
    if (sessionStorage.getItem('suspension_auth') !== 'true') return;
    try {
        if (!Array.isArray(bauteileData) || bauteileData.length === 0) return;
        let rowWithId = bauteileData.find(b => b.id);
        if (!rowWithId || !rowWithId.id) return;
        const r = await fetch(`${SUPABASE_URL}/bauteile?id=eq.${rowWithId.id}&select=id,Notizen`, { headers: getAuthHeaders(), cache: 'no-store' });
        if (!r.ok) return;
        const rows = await r.json();
        if (!Array.isArray(rows) || rows.length === 0) return;
        let serverNotes = rows[0].Notizen || '';
        let withoutCfg = serverNotes.replace(/<!--cfg:.*?-->/g, '').trim();
        let cfgTag = `<!--cfg:${savedDate}|${savedDFDate}-->`;
        let newNotes = withoutCfg ? `${withoutCfg} ${cfgTag}` : cfgTag;
        const patchRes = await fetch(`${SUPABASE_URL}/bauteile?id=eq.${rowWithId.id}`, {
            method: 'PATCH',
            headers: getAuthHeaders(),
            body: JSON.stringify({ Notizen: newNotes })
        });
        if (patchRes.ok) {
            cfgCarrierId = rowWithId.id;
            serverBaseline.bauteile.set(rowWithId.id, JSON.stringify(cleanBauteilRowForSupabase(rowWithId, true)));
            showToast();
        }
    } catch (e) {
        console.warn('Cloud config sync error:', e);
    }
}

function updateTargetDate(newDateStr) {
    pushHistory();
    if (!newDateStr) return;
    let d = new Date(newDateStr);
    if (!isNaN(d.getTime())) {
        savedDate = newDateStr;
        targetDate = d;
        localStorage.setItem('suspension_target_date', newDateStr);
        renderBauteile();
        updateDashboard();
        if(typeof renderGanttChart === 'function') renderGanttChart();
        syncCloudConfigDates();
    }
}

function updateDesignFreezeDate(newDateStr) {
    pushHistory();
    if (!newDateStr) return;
    let d = new Date(newDateStr);
    if (!isNaN(d.getTime())) {
        savedDFDate = newDateStr;
        dfDateGlobal = d;
        localStorage.setItem('suspension_df_date', newDateStr);
        updateDashboard(); // re-renders mini-gantt
        if(typeof renderGanttChart === 'function') renderGanttChart();
        syncCloudConfigDates();
    }
}

// Tab Switching
function switchTab(tabId) {
    if (tabId === 'lieferanten' && sessionStorage.getItem('suspension_auth') !== 'true') {
        return;
    }

    document.querySelectorAll('.tab-btn').forEach(btn => {
        let attr = btn.getAttribute('onclick') || '';
        if (attr.includes(tabId)) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
    document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
    let target = document.getElementById(tabId);
    if (target) target.classList.add('active');
    if (tabId === 'gantt' && typeof renderGanttChart === 'function') {
        renderGanttChart();
    }
    if (target) target.scrollTop = 0;
    let ca = document.querySelector('.content-area');
    if (ca) ca.scrollTop = 0;
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Fetch Data
async function loadData() {
    try {
        const bRes = await fetch(`${SUPABASE_URL}/bauteile?select=*`, { headers: getAuthHeaders(), cache: 'no-store' });
        if (!bRes.ok) { const errText = await bRes.text(); throw new Error('Bauteile laden fehlgeschlagen: ' + bRes.status + ' ' + errText); }
        bauteileData = await bRes.json();
        if (!Array.isArray(bauteileData)) throw new Error('Bauteile: Ungültige Antwort: ' + JSON.stringify(bauteileData));
        let bColsRaw = bauteileData.length > 0 ? Object.keys(bauteileData[0]).filter(k => k !== 'id') : ['Bauteil-Name', 'Baugruppe', 'Unterbaugruppe', 'Fertiger / Firma', 'Verantwortlich', 'Dringlichkeit', 'Status', 'Assembly Zeit', 'Montage Zeit', 'Fertigungsdauer', 'Kontrollzeit & Puffer', 'Notizen', 'Benötigte Normteile', 'Unterbaugruppen-Status'];
        supabaseBauteileColumns = [...bColsRaw];

        let fixLieferColName = bColsRaw.find(c => ['Fix Lieferdatum', 'Fixes Lieferdatum', 'Fixe Deadline Lieferung', 'Fixe Deadline Lieferdatum', 'Spätestes Lieferdatum (Fix)', 'Fixes Spät. Lieferdatum'].includes(c)) || 'Fix Lieferdatum';
        let fixAbschickColName = bColsRaw.find(c => ['Fix Abschickdatum', 'Fixes Abschickdatum', 'Fixe Deadline'].includes(c)) || 'Fix Abschickdatum';
        let bPref = [
            'Bauteil-Name',
            'Baugruppe',
            'Unterbaugruppe',
            'Fertiger / Firma',
            'Material',
            'Verantwortlich',
            'Dringlichkeit',
            'Notizen',
            'Status',
            'Kontrollzeit & Puffer',
            'Fertigungsdauer / Lieferzeit',
            fixAbschickColName,
            fixLieferColName,
            'Benötigte Normteile',
            'Weekly Meeting (langtext)',
            'Weekly Meeting 2 (langtext)',
            'Assembly Zeit',
            'Montage Zeit',
            'Unterbaugruppen-Status'
        ];
        bauteileColumns = [...new Set([...bPref.filter(c => bColsRaw.includes(c) || c === fixLieferColName || c === fixAbschickColName || c === 'Material'), ...bColsRaw])];

        // Hydrate cloud target dates (Rolling Chassis Target & Design Freeze) & Fix Lieferdatum from metadata
        let cloudCfgApplied = false;
        cfgCarrierId = null;
        bauteileData.forEach(r => {
            let notes = r['Notizen'] || '';
            if (!cloudCfgApplied) {
                let cfgMatch = notes.match(/<!--cfg:(.*?)-->/);
                if (cfgMatch && cfgMatch[1]) {
                    cfgCarrierId = r.id || null;
                    let parts = cfgMatch[1].split('|');
                    if (parts[0]) {
                        let dT = new Date(parts[0]);
                        if (!isNaN(dT.getTime())) {
                            savedDate = parts[0];
                            targetDate = dT;
                            localStorage.setItem('suspension_target_date', savedDate);
                            let tInput = document.getElementById('targetDateInput');
                            if (tInput) tInput.value = savedDate;
                        }
                    }
                    if (parts[1]) {
                        let dDF = new Date(parts[1]);
                        if (!isNaN(dDF.getTime())) {
                            savedDFDate = parts[1];
                            dfDateGlobal = dDF;
                            localStorage.setItem('suspension_df_date', savedDFDate);
                            let dfInput = document.getElementById('designFreezeDateInput');
                            if (dfInput) dfInput.value = savedDFDate;
                        }
                    }
                    cloudCfgApplied = true;
                }
            }

            let flVal = r[fixLieferColName] || '';
            if (!flVal) {
                let flMatch = notes.match(/<!--fixliefer:(.*?)-->/);
                if (flMatch && flMatch[1]) flVal = flMatch[1];
            }
            r[fixLieferColName] = flVal || '';

            let matVal = r['Material'] || '';
            if (!matVal) {
                let matMatch = notes.match(/<!--material:(.*?)-->/);
                if (matMatch && matMatch[1]) matVal = matMatch[1];
            }
            r['Material'] = matVal || '';
            r['Notizen'] = stripBauteilNotizenMeta(notes);
        });
        
        const lRes = await fetch(`${SUPABASE_URL}/lieferanten?select=*`, { headers: getAuthHeaders(), cache: 'no-store' });
        if (!lRes.ok) { const errText = await lRes.text(); throw new Error('Lieferanten laden fehlgeschlagen: ' + lRes.status + ' ' + errText); }
        lieferantenData = await lRes.json();
        if (!Array.isArray(lieferantenData)) throw new Error('Lieferanten: Ungültige Antwort');
        let lColsRaw = lieferantenData.length > 0 ? Object.keys(lieferantenData[0]).filter(k => k !== 'id') : ['Fertigungsverfahren', 'Firma (Fertiger)', 'Zusammenarbeit', 'Typ', 'Teile / Komponenten (ct8)', 'Email', 'Webseite', 'Notizen'];
        supabaseLieferantenColumns = [...lColsRaw];
        
        // Find existing column name in Supabase or use 'Status Saison'
        let saisonColName = lColsRaw.find(c => c === 'Status Saison' || c === 'Saison Status' || c === 'Bestätigt für Saison' || c === 'Bestätigt für Saison (Check)') || 'Status Saison';
        
        let lPref = ['Fertigungsverfahren', 'Firma (Fertiger)', saisonColName, 'Zusammenarbeit', 'Typ', 'Teile / Komponenten (ct8)', 'Email', 'Webseite', 'Notizen', 'Kontakt & Notizen'];
        lieferantenColumns = [...new Set([...lPref.filter(c => lColsRaw.includes(c) || c === saisonColName), ...lColsRaw])];
        
        // Hydrate sponsor season status (Offen, Angefragt, Bestätigt, Abgesagt)
        lieferantenData.forEach(r => {
            let notes = r['Notizen'] || '';
            let s = '';
            
            // 1. Direct column checks
            if (r['Status Saison'] !== undefined && r['Status Saison'] !== null && r['Status Saison'] !== '') {
                s = r['Status Saison'];
            } else if (r['Saison Status'] !== undefined && r['Saison Status'] !== null && r['Saison Status'] !== '') {
                s = r['Saison Status'];
            } else if (r['Bestätigt für Saison'] !== undefined && r['Bestätigt für Saison'] !== null && r['Bestätigt für Saison'] !== '') {
                s = r['Bestätigt für Saison'];
            } else if (r['Bestätigt für Saison (Check)'] !== undefined && r['Bestätigt für Saison (Check)'] !== null && r['Bestätigt für Saison (Check)'] !== '') {
                let v = r['Bestätigt für Saison (Check)'];
                if (v === 'true' || v === true) s = 'Bestätigt';
                else s = 'Offen';
            } else {
                // 2. Check notes metadata
                let match = notes.match(/<!--saison:(.*?)-->/);
                if (match && match[1]) {
                    s = match[1];
                } else if (notes.includes('[Saison: Bestätigt]')) {
                    s = 'Bestätigt';
                } else {
                    let f = r['Firma (Fertiger)'] || '';
                    if (f) {
                        let savedStatus = localStorage.getItem('spon_status_' + f);
                        if (savedStatus) s = savedStatus;
                        else if (localStorage.getItem('spon_conf_' + f) === 'true') s = 'Bestätigt';
                    }
                }
            }
            
            let finalStatus = normalizeSaisonStatus(s);
            r['Status Saison'] = finalStatus;
            r['Bestätigt für Saison (Check)'] = finalStatus === 'Bestätigt' ? 'true' : 'false';
            r[saisonColName] = finalStatus;
        });
        
        const nRes = await fetch(`${SUPABASE_URL}/normteile?select=*`, { headers: getAuthHeaders(), cache: 'no-store' });
        if (!nRes.ok) { const errText = await nRes.text(); throw new Error('Normteile laden fehlgeschlagen: ' + nRes.status + ' ' + errText); }
        normteileData = await nRes.json();
        if (!Array.isArray(normteileData)) throw new Error('Normteile: Ungültige Antwort');
        let nColsRaw = normteileData.length > 0 ? Object.keys(normteileData[0]).filter(k => k !== 'id') : ['Normteil Name', 'Kategorie', 'Beschreibung / Norm', 'Shop Link', 'Bestand', 'Geprüft am (Datum)', 'Bestellte Stückzahl (Zahl)', 'Bestellt am (Datum)', 'Angekommen (Check)'];
        supabaseNormteileColumns = [...nColsRaw];
        normteileColumns = [...nColsRaw];
        
        let applySort = (type, arr) => {
            let pref = null;
            try { pref = JSON.parse(localStorage.getItem('colOrder_' + type)); } catch(e){}
            if (pref && Array.isArray(pref)) {
                arr.sort((a,b) => {
                    let iA = pref.indexOf(a); let iB = pref.indexOf(b);
                    if(iA === -1) iA = 999; if(iB === -1) iB = 999;
                    return iA - iB;
                });
            }
        };
        if (localStorage.getItem('colOrder_bauteile_ver') !== '2') {
            localStorage.removeItem('colOrder_bauteile');
            localStorage.setItem('colOrder_bauteile_ver', '2');
        }
        applySort('bauteile', bauteileColumns);
        applySort('lieferanten', lieferantenColumns);
        applySort('normteile', normteileColumns);

        // If Fix Lieferdatum or Material weren't explicitly positioned yet in saved colOrder_bauteile, place them cleanly
        try {
            let bPref = JSON.parse(localStorage.getItem('colOrder_bauteile'));
            if (Array.isArray(bPref) && !bPref.includes(fixLieferColName)) {
                let flIdx = bauteileColumns.indexOf(fixLieferColName);
                let fdIdx = bauteileColumns.indexOf(fixAbschickColName);
                if (flIdx !== -1 && fdIdx !== -1) {
                    bauteileColumns.splice(flIdx, 1);
                    fdIdx = bauteileColumns.indexOf(fixAbschickColName);
                    bauteileColumns.splice(fdIdx + 1, 0, fixLieferColName);
                }
            }
            if (Array.isArray(bPref) && !bPref.includes('Material')) {
                let mIdx = bauteileColumns.indexOf('Material');
                let fIdx = bauteileColumns.indexOf('Fertiger / Firma');
                if (mIdx !== -1 && fIdx !== -1) {
                    bauteileColumns.splice(mIdx, 1);
                    fIdx = bauteileColumns.indexOf('Fertiger / Firma');
                    bauteileColumns.splice(fIdx + 1, 0, 'Material');
                }
            }
        } catch(e) {}
        
        // Ensure Status Saison (or saisonColName) is directly behind 'Firma (Fertiger)'
        let fIdx = lieferantenColumns.indexOf('Firma (Fertiger)');
        let cIdx = lieferantenColumns.indexOf(saisonColName);
        if (cIdx === -1) {
            cIdx = lieferantenColumns.indexOf('Status Saison');
            if (cIdx === -1) cIdx = lieferantenColumns.indexOf('Bestätigt für Saison (Check)');
        }
        if (cIdx === -1) {
            if (fIdx !== -1) lieferantenColumns.splice(fIdx + 1, 0, saisonColName);
            else lieferantenColumns.push(saisonColName);
        } else if (fIdx !== -1 && cIdx !== fIdx + 1) {
            let colToMove = lieferantenColumns[cIdx];
            lieferantenColumns.splice(cIdx, 1);
            fIdx = lieferantenColumns.indexOf('Firma (Fertiger)');
            lieferantenColumns.splice(fIdx + 1, 0, colToMove);
        }
        
        if(!bauteileColumns.includes('Unterbaugruppe')) {
            let index = bauteileColumns.indexOf('Baugruppe');
            if (index !== -1) {
                bauteileColumns.splice(index + 1, 0, 'Unterbaugruppe');
            } else {
                bauteileColumns.push('Unterbaugruppe');
            }
        }
        
        if (!cfgCarrierId && bauteileData.length > 0 && bauteileData[0].id) {
            cfgCarrierId = bauteileData[0].id;
        }
        captureServerBaselines();

        renderBauteile();
        renderLieferanten();
        renderNormteile();
        renderGanttChart();
        updateDashboard();
    } catch (error) {
        console.error("Fehler beim Laden der Daten:", error);
        alert("LADEFEHLER: " + error.message);
    }
}

function cleanBauteilRowForSupabase(r, attachCfg) {
    let knownBCols = (supabaseBauteileColumns && supabaseBauteileColumns.length > 0)
        ? supabaseBauteileColumns
        : bauteileColumns;
    let fixLieferSupabaseCol = knownBCols.find(c => ['Fix Lieferdatum', 'Fixes Lieferdatum', 'Fixe Deadline Lieferung', 'Fixe Deadline Lieferdatum', 'Spätestes Lieferdatum (Fix)', 'Fixes Spät. Lieferdatum'].includes(c));

    let o = {};
    knownBCols.forEach(c => {
        let val = r[c] === undefined ? '' : r[c];
        if ((val === '' || val === null) && isBauteilDateCol(c)) {
            o[c] = null;
        } else {
            o[c] = val;
        }
    });

    let rawNotes = stripBauteilNotizenMeta(o['Notizen'] || '');
    let flVal = (fixLieferSupabaseCol ? r[fixLieferSupabaseCol] : r['Fix Lieferdatum']) || '';

    if (fixLieferSupabaseCol) {
        o[fixLieferSupabaseCol] = (flVal === '' || flVal === null) ? null : flVal;
    } else if (flVal) {
        rawNotes = rawNotes ? `${rawNotes} <!--fixliefer:${flVal}-->` : `<!--fixliefer:${flVal}-->`;
    }

    let matVal = (r['Material'] || '').trim();
    if (knownBCols.includes('Material')) {
        o['Material'] = matVal;
    } else if (matVal) {
        rawNotes = rawNotes ? `${rawNotes} <!--material:${matVal}-->` : `<!--material:${matVal}-->`;
    }

    if (attachCfg) {
        let cfgTag = `<!--cfg:${savedDate}|${savedDFDate}-->`;
        rawNotes = rawNotes ? `${rawNotes} ${cfgTag}` : cfgTag;
    }
    if ('Notizen' in o || knownBCols.includes('Notizen')) {
        o['Notizen'] = rawNotes;
    }
    return o;
}

function cleanLieferantRowForSupabase(r) {
    let o = {};
    let knownCols = (supabaseLieferantenColumns && supabaseLieferantenColumns.length > 0)
        ? supabaseLieferantenColumns
        : ['Fertigungsverfahren', 'Firma (Fertiger)', 'Teile / Komponenten (ct8)', 'Email', 'Webseite', 'Notizen', 'Zusammenarbeit', 'Typ'];

    knownCols.forEach(c => {
        o[c] = r[c] === undefined ? '' : r[c];
    });

    let status = normalizeSaisonStatus(r['Status Saison']);
    let isConf = status === 'Bestätigt';

    if (knownCols.includes('Status Saison')) {
        o['Status Saison'] = status;
    } else if (knownCols.includes('Saison Status')) {
        o['Saison Status'] = status;
    } else if (knownCols.includes('Bestätigt für Saison')) {
        o['Bestätigt für Saison'] = status;
    } else if (knownCols.includes('Bestätigt für Saison (Check)')) {
        o['Bestätigt für Saison (Check)'] = isConf ? 'true' : (status !== 'Offen' ? status : 'false');
    } else {
        let rawNotes = (o['Notizen'] || '').replace(/<!--saison:(.*?)-->/g, '').replace(/\[Saison: (.*?)\]/g, '').trim();
        o['Notizen'] = status !== 'Offen' ? (rawNotes ? rawNotes + ` <!--saison:${status}-->` : `<!--saison:${status}-->`) : rawNotes;
    }
    return o;
}

function cleanNormteilRowForSupabase(r) {
    let knownCols = (supabaseNormteileColumns && supabaseNormteileColumns.length > 0)
        ? supabaseNormteileColumns
        : normteileColumns;
    let o = {};
    knownCols.forEach(c => {
        let val = r[c] === undefined ? '' : r[c];
        if ((val === '' || val === null) && isBauteilDateCol(c)) {
            o[c] = null;
        } else {
            o[c] = val;
        }
    });
    return o;
}

function captureServerBaselines() {
    serverBaseline.bauteile = new Map();
    bauteileData.forEach(r => {
        if (r.id) {
            let attachCfg = (cfgCarrierId && r.id === cfgCarrierId);
            serverBaseline.bauteile.set(r.id, JSON.stringify(cleanBauteilRowForSupabase(r, attachCfg)));
        }
    });
    serverBaseline.lieferanten = new Map();
    lieferantenData.forEach(r => {
        if (r.id) {
            serverBaseline.lieferanten.set(r.id, JSON.stringify(cleanLieferantRowForSupabase(r)));
        }
    });
    serverBaseline.normteile = new Map();
    normteileData.forEach(r => {
        if (r.id) {
            serverBaseline.normteile.set(r.id, JSON.stringify(cleanNormteilRowForSupabase(r)));
        }
    });
    explicitDeletedIds = {
        bauteile: new Set(),
        lieferanten: new Set(),
        normteile: new Set()
    };
}

async function syncTableDiff(tableName, rows, cleanRowFn, baselineMap, deletedSet) {
    // 1. Targeted deletes (only rows explicitly deleted by THIS user)
    for (const delId of deletedSet) {
        let res = await fetch(`${SUPABASE_URL}/${tableName}?id=eq.${encodeURIComponent(delId)}`, {
            method: 'DELETE',
            headers: getAuthHeaders(),
            cache: 'no-store'
        });
        if (!res.ok) {
            const err = await res.text();
            throw new Error(`Fehler beim Löschen in ${tableName}: ${err}`);
        }
    }

    // 2. New rows (INSERT only rows without id) & modified rows (PATCH only changed rows by id)
    let toInsert = [];
    let toPatch = [];

    rows.forEach((r, idx) => {
        let cleanObj = cleanRowFn(r, idx);
        if (!r.id) {
            toInsert.push(cleanObj);
        } else {
            let serialized = JSON.stringify(cleanObj);
            if (!baselineMap.has(r.id) || baselineMap.get(r.id) !== serialized) {
                toPatch.push({ id: r.id, payload: cleanObj });
            }
        }
    });

    if (toInsert.length > 0) {
        let insRes = await fetch(`${SUPABASE_URL}/${tableName}`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify(toInsert)
        });
        if (!insRes.ok) {
            const err = await insRes.text();
            throw new Error(`Fehler beim Anlegen in ${tableName}: ${err}`);
        }
    }

    if (toPatch.length > 0) {
        await Promise.all(toPatch.map(async ({ id, payload }) => {
            let patchRes = await fetch(`${SUPABASE_URL}/${tableName}?id=eq.${encodeURIComponent(id)}`, {
                method: 'PATCH',
                headers: getAuthHeaders(),
                body: JSON.stringify(payload)
            });
            if (!patchRes.ok) {
                const err = await patchRes.text();
                throw new Error(`Fehler beim Aktualisieren in ${tableName} (${id}): ${err}`);
            }
        }));
    }
}

async function saveData() {
    const saveBtn = document.getElementById('saveBtn');
    saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Speichern...';
    hasUnsavedChanges = false;
    historyStack = [];
    updateUndoButton();
    saveBtn.style.backgroundColor = '';

    try {
        if (bauteileData.length === 0) {
            alert('Sicherheits-Stopp: Die Daten wurden nicht korrekt geladen. Speichern blockiert!');
            saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Speichern';
            return;
        }

        // Ensure one active row carries <!--cfg:target|df--> if previous carrier was deleted
        let activeCarrier = bauteileData.find(r => r.id && r.id === cfgCarrierId) || bauteileData.find(r => r.id) || null;
        let activeCarrierId = activeCarrier ? activeCarrier.id : null;

        await syncTableDiff(
            'bauteile',
            bauteileData,
            (r, idx) => cleanBauteilRowForSupabase(r, activeCarrierId ? r.id === activeCarrierId : idx === 0),
            serverBaseline.bauteile,
            explicitDeletedIds.bauteile
        );

        await syncTableDiff(
            'lieferanten',
            lieferantenData,
            (r) => cleanLieferantRowForSupabase(r),
            serverBaseline.lieferanten,
            explicitDeletedIds.lieferanten
        );

        await syncTableDiff(
            'normteile',
            normteileData,
            (r) => cleanNormteilRowForSupabase(r),
            serverBaseline.normteile,
            explicitDeletedIds.normteile
        );

        showToast();
    } catch (e) {
        console.error(e);
        alert("Speicherfehler: " + (e.message || "Unbekannter Fehler"));
    } finally {
        saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Speichern';
        loadData();
    }
}

function showToast() {
    const toast = document.getElementById('toast');
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3000);
}

function isStandardBCol(col) {
    let lc = col.toLowerCase();
    if (lc.includes('assembly') || lc.includes('montage') || lc.includes('fertigung') || lc.includes('kontroll')) return true;
    return ['baugruppe', 'unterbaugruppe', 'unterbaugruppen-status', 'bauteil-name', 'fertiger / firma', 'material', 'verantwortlich', 'dringlichkeit', 'status', 'notizen', 'benötigte normteile', 'fix abschickdatum', 'fix lieferdatum', 'fixe deadline', 'fixes lieferdatum', 'fixe deadline lieferung', 'fixe deadline lieferdatum'].includes(lc);
}

function getPartCriticalInfo(part, dates) {
    let status = part["Status"] || 'Nicht begonnen';
    let todayNoTime = new Date();
    todayNoTime.setHours(0, 0, 0, 0);

    let targetCheck = null;
    let type = null;
    let maxDays = -1;

    if (['Nicht begonnen', 'Designing', 'Fertigungszeichnung', 'Kontrolle'].includes(status)) {
        targetCheck = dates.kontrolle;
        type = 'Design';
        maxDays = 7;
    } else if (status === 'Zu bestellen') {
        targetCheck = dates.abschickdatum;
        type = 'Bestellung';
        maxDays = 7;
    } else if (['Bestellt', 'In Fertigung', 'In Lieferung'].includes(status)) {
        targetCheck = dates.lieferdatum;
        type = 'Lieferung';
        maxDays = -1;
    }

    if (!targetCheck) return null;
    let dNoTime = new Date(targetCheck);
    dNoTime.setHours(0, 0, 0, 0);
    let diffDays = Math.ceil((dNoTime - todayNoTime) / (1000 * 60 * 60 * 24));
    if (diffDays <= maxDays) {
        return { p: part, diffDays, type, date: targetCheck, status };
    }
    return null;
}

function calculateDates(row) {
    let keys = Object.keys(row);
    let getVal = (search) => {
        let key = keys.find(k => k.toLowerCase().includes(search));
        return key ? parseInt(row[key]) || 0 : 0;
    };
    let parseDateVal = (val) => {
        if (!val) return null;
        let v = val;
        // Handle potential DD.MM.YYYY format
        if (typeof v === 'string' && v.includes('.')) {
            let parts = v.split('.');
            if (parts.length === 3) v = `${parts[2]}-${parts[1]}-${parts[0]}`;
        }
        let d = new Date(v);
        return !isNaN(d.getTime()) ? d : null;
    };
    
    let assembly = getVal('assembly');
    let montage = getVal('montage');
    let fertigung = getVal('fertigung');
    let kontrolle = getVal('kontroll');
    
    let dLiefer, dAbschick, dKontrolle, dTarget;

    // 1. Explicit Abschickdatum ('Fix Abschickdatum', 'Fixe Deadline', 'Bestelldatum', etc.)
    let abschickKey = keys.find(k => {
        let lc = k.toLowerCase();
        return lc === 'fix abschickdatum' || lc === 'fixe deadline' || lc.includes('abschickdatum') || lc.includes('bestelldatum') || (lc.includes('deadline') && !lc.includes('liefer'));
    });
    // 2. Explicit Lieferdatum ('Fix Lieferdatum', 'Fixes Lieferdatum', etc.)
    let lieferKey = keys.find(k => {
        let lc = k.toLowerCase();
        return lc === 'fix lieferdatum' || lc === 'fixes lieferdatum' || (lc.includes('lieferdatum') && !lc.includes('spät.')) || (lc.includes('deadline') && lc.includes('liefer'));
    });

    let explicitAbschick = abschickKey ? parseDateVal(row[abschickKey]) : null;
    let explicitLiefer = lieferKey ? parseDateVal(row[lieferKey]) : null;

    if (explicitAbschick && explicitLiefer) {
        // Both explicitly fixed
        dAbschick = explicitAbschick;
        dKontrolle = new Date(dAbschick);
        dKontrolle.setDate(dKontrolle.getDate() - kontrolle);

        dLiefer = explicitLiefer;
        dTarget = new Date(dLiefer);
        dTarget.setDate(dTarget.getDate() + assembly + montage);
    } else if (explicitLiefer) {
        // Fixed Lieferdatum: backward inkl. Lieferzeit & Kontrollzeit
        dLiefer = explicitLiefer;

        dAbschick = new Date(dLiefer);
        dAbschick.setDate(dAbschick.getDate() - fertigung);

        dKontrolle = new Date(dAbschick);
        dKontrolle.setDate(dKontrolle.getDate() - kontrolle);

        dTarget = new Date(dLiefer);
        dTarget.setDate(dTarget.getDate() + assembly + montage);
    } else if (explicitAbschick) {
        // Fixed Abschickdatum: forward to Lieferdatum/Target, backward to Kontrolle
        dAbschick = explicitAbschick;

        dLiefer = new Date(dAbschick);
        dLiefer.setDate(dLiefer.getDate() + fertigung);

        dTarget = new Date(dLiefer);
        dTarget.setDate(dTarget.getDate() + assembly + montage);

        dKontrolle = new Date(dAbschick);
        dKontrolle.setDate(dKontrolle.getDate() - kontrolle);
    } else {
        // Normal backward calculation from global target date
        dTarget = new Date(targetDate);
        
        dLiefer = new Date(dTarget);
        dLiefer.setDate(dLiefer.getDate() - assembly - montage);
        
        dAbschick = new Date(dLiefer);
        dAbschick.setDate(dAbschick.getDate() - fertigung);
        
        dKontrolle = new Date(dAbschick);
        dKontrolle.setDate(dKontrolle.getDate() - kontrolle);
    }
    
    return { lieferdatum: dLiefer, abschickdatum: dAbschick, kontrolle: dKontrolle, targetDatum: dTarget };
}

// Strip type suffixes from column names for display
function displayCol(col) {
    return col.replace(/\s*\((langtext|datum|zahl|check)\)\s*/gi, '').trim();
}
function partialUpdateBauteile(index) {
    let row = bauteileData[index];
    if (!row) return;
    
    // Recalculate dates if this was a date-affecting change
    let dates = calculateDates(row);
    
    // Update calculated date cells if they exist
    let kCell = document.getElementById(`date-kontrolle-${index}`);
    if (kCell) kCell.innerHTML = dates.kontrolle.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'});
    
    let aCell = document.getElementById(`date-abschick-${index}`);
    if (aCell) aCell.innerHTML = dates.abschickdatum.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'});
    
    let lCell = document.getElementById(`date-liefer-${index}`);
    if (lCell) lCell.innerHTML = dates.lieferdatum.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'});

    let tr = kCell ? kCell.closest('tr') : null;
    if (tr) {
        if (getPartCriticalInfo(row, dates)) tr.setAttribute('data-critical', 'true');
        else tr.removeAttribute('data-critical');
        tr.setAttribute('data-owner', (row['Verantwortlich'] || '').trim());
    }

    let gName = row["Baugruppe"] || 'Sonstiges';
    const tbody = document.getElementById('bauteileBody');
    if (tbody) {
        let gHeader = [...tbody.querySelectorAll('tr.group-header')].find(h => h.getAttribute('data-group') === gName);
        if (gHeader) {
            let sumSpan = gHeader.querySelector('.baugruppe-summary');
            if (sumSpan) sumSpan.outerHTML = buildBaugruppeSummaryHtml(gName);
        }
    }
    updateBauteileOwnerSuggestions();

    // Update dashboard and gantt chart since they don't disrupt user focus
    updateDashboard();
    if(typeof renderGanttChart === 'function') renderGanttChart();
}

function buildBaugruppeSummaryHtml(groupName) {
    const groupParts = bauteileData.filter(b => (b["Baugruppe"] || 'Sonstiges') === groupName);
    const total = groupParts.length;
    const prog = calculateWeightedProgress(groupParts);
    const inLagerCount = groupParts.filter(p => ['Im Lager', 'Assembled', 'Fertig montiert'].includes(p["Status"])).length;
    let critCount = 0;
    groupParts.forEach(p => {
        if (getPartCriticalInfo(p, calculateDates(p))) critCount++;
    });

    const barSegs = prog.segments.map(seg =>
        `<span style="width:${seg.widthPct.toFixed(2)}%; height:100%; background:${seg.color}; display:block;"></span>`
    ).join('');

    let critBadge = critCount > 0
        ? `<span class="baugruppe-pill" style="background:rgba(239,68,68,0.18); color:#f87171; border:1px solid rgba(239,68,68,0.38);" title="${critCount} kritische Bauteile (überfällig oder ≤ 7 Tage)"><i class="fa-solid fa-triangle-exclamation"></i> ${critCount} kritisch</span>`
        : '';

    let lagerBadge = '';
    if (total > 0 && inLagerCount === total) {
        lagerBadge = `<span class="baugruppe-pill" style="background:rgba(16,185,129,0.18); color:#34d399; border:1px solid rgba(16,185,129,0.38);"><i class="fa-solid fa-circle-check"></i> ${inLagerCount}/${total} im Lager</span>`;
    } else if (inLagerCount > 0) {
        lagerBadge = `<span class="baugruppe-pill" style="background:rgba(6,182,212,0.16); color:#22d3ee; border:1px solid rgba(6,182,212,0.35);"><i class="fa-solid fa-box"></i> ${inLagerCount}/${total} im Lager</span>`;
    } else {
        lagerBadge = `<span style="color:var(--text-muted); font-weight:500;">(${total} Bauteil${total === 1 ? '' : 'e'})</span>`;
    }

    return `<span class="baugruppe-summary">
        <span class="baugruppe-mini-bar" title="${prog.percent}% Gesamtfortschritt in dieser Baugruppe">${barSegs}</span>
        <span style="color:var(--text-main);">${prog.percent}%</span>
        ${critBadge}
        ${lagerBadge}
    </span>`;
}

// Rendering
function renderBauteile() {
    const thead = document.getElementById('bauteileHead');
    const tbody = document.getElementById('bauteileBody');
    
    // Build Head
    let headHtml = '<tr>';
    bauteileColumns.forEach(col => {
        let lc = col.toLowerCase();
        if (lc.includes('assembly') || lc.includes('montage') || lc === 'unterbaugruppen-status') return;
        let sClass = col === 'Bauteil-Name' ? ' class="sticky-col-main"' : '';
        let isFirst = col === 'Bauteil-Name';
        let colTitle = displayCol(col);
        if (lc === 'fix abschickdatum' || lc === 'fixe deadline' || lc === 'fixes abschickdatum') {
            colTitle = `<span title="Optional: Fixiert Spät. Abschickdatum (Lieferdatum vorwärts, Kontrolle rückwärts)"><i class="fa-solid fa-paper-plane" style="color:#f87171; margin-right:4px;"></i>Fix Abschickdatum</span>`;
        } else if (lc === 'fix lieferdatum' || lc === 'fixes lieferdatum' || lc === 'fixe deadline lieferung' || lc === 'fixe deadline lieferdatum' || lc === 'spätestes lieferdatum (fix)' || lc === 'fixes spät. lieferdatum') {
            colTitle = `<span title="Optional: Fixiert Spät. Lieferdatum (Abschickdatum inkl. Lieferzeit & Kontrolle rückwärts)"><i class="fa-solid fa-truck-fast" style="color:#38bdf8; margin-right:4px;"></i>Fix Lieferdatum</span>`;
        }
        headHtml += `<th${sClass}>
            <div style="display:flex; justify-content:space-between; align-items:center;">
                ${!isFirst ? `<button style="background:none;border:none;color:inherit;cursor:pointer;opacity:0.4;padding:0 4px;" onclick="moveCol('bauteile', '${col}', -1)"><i class="fa-solid fa-caret-left"></i></button>` : '<span></span>'}
                <span style="flex-grow:1; text-align:center;">${colTitle}</span>
                <div style="white-space:nowrap;">
                    ${!isFirst ? `<button style="background:none;border:none;color:inherit;cursor:pointer;opacity:0.4;padding:0 4px;" onclick="moveCol('bauteile', '${col}', 1)"><i class="fa-solid fa-caret-right"></i></button>` : ''}
                    ${!isStandardBCol(col) ? `<button class="delete-btn" style="padding:2px; font-size:10px; margin-left:4px;" onclick="delBauteilColumn('${col}')"><i class="fa-solid fa-xmark"></i></button>` : ''}
                </div>
            </div>
        </th>`;
        if (col === 'Status') {
            headHtml += `<th>Fertig zur Kontrolle (CAD)</th>`;
            headHtml += `<th>Spät. Abschickdatum</th>`;
            headHtml += `<th>Spät. Lieferdatum</th>`;
        }
    });
    headHtml += `<th></th></tr>`;
    thead.innerHTML = headHtml;

    // Body
    tbody.innerHTML = '';
    const suppliers = lieferantenData.map(l => l["Firma (Fertiger)"]).filter(s => s && s.trim() !== "");
    
    // Populate Datalist for Baugruppen
    const uniqueGroups = [...new Set(bauteileData.map(b => b["Baugruppe"] || 'Sonstiges'))].sort();
    const datalist = document.getElementById('baugruppenList');
    if (datalist) datalist.innerHTML = uniqueGroups.map(g => `<option value="${g}">`).join('');
    
    // Sort Data visually by Baugruppe and then by Bauteil-Name
    let sortedData = [...bauteileData].map((row, index) => ({row, index})).sort((a,b) => {
        let gA = a.row["Baugruppe"] || 'Sonstiges';
        let gB = b.row["Baugruppe"] || 'Sonstiges';
        if (gA === 'Sonstiges' && gB !== 'Sonstiges') return 1;
        if (gB === 'Sonstiges' && gA !== 'Sonstiges') return -1;
        let cmp1 = gA.localeCompare(gB);
        if (cmp1 !== 0) return cmp1;

        let uA = a.row["Unterbaugruppe"] || 'Keine';
        let uB = b.row["Unterbaugruppe"] || 'Keine';
        let cmp2 = uA.localeCompare(uB);
        if (cmp2 !== 0) return cmp2;

        let nA = a.row["Bauteil-Name"] || '';
        let nB = b.row["Bauteil-Name"] || '';
        return nA.localeCompare(nB);
    });
    
    let currentGroup = null;
    let currentSubGroup = null;
    let subRowIdx = 0;

    sortedData.forEach(({row, index}) => {
        let group = row["Baugruppe"] || 'Sonstiges';
        let subGroup = row["Unterbaugruppe"] || 'Keine';

        if (group !== currentGroup) {
            currentGroup = group;
            currentSubGroup = null; // force subgroup refresh
            subRowIdx = 0;
            // Inject Baugruppe Header (collapsible)
            const headerTr = document.createElement('tr');
            const isCollapsed = collapsedBaugruppen.has(currentGroup);
            headerTr.className = 'group-header' + (isCollapsed ? ' is-collapsed' : '');
            headerTr.setAttribute('data-group', currentGroup);
            const gName = currentGroup;
            headerTr.onclick = () => toggleBaugruppe(gName);
            headerTr.title = 'Klicken zum Ein- oder Ausklappen';
            headerTr.innerHTML = `<td colspan="100%"><div class="sticky-group-header"><i class="fa-solid fa-chevron-down group-chevron"></i><i class="fa-solid fa-layer-group" style="margin-right:8px;"></i> ${currentGroup} ${buildBaugruppeSummaryHtml(gName)}</div></td>`;
            tbody.appendChild(headerTr);
        }

        if (subGroup !== currentSubGroup) {
            currentSubGroup = subGroup;
            subRowIdx = 0;
            let aZeit = row["Assembly Zeit"] || 0;
            let mZeit = row["Montage Zeit"] || 0;
            let uStatus = row["Unterbaugruppen-Status"] || 'Ausstehend';

            let subParts = bauteileData.filter(b => (b["Baugruppe"] || 'Sonstiges') === currentGroup && (b["Unterbaugruppe"] || 'Keine') === currentSubGroup);
            let missingInSub = subParts.filter(p => !['Im Lager', 'Assembled', 'Fertig montiert'].includes(p["Status"]));
            let subBadge = '';
            if (currentSubGroup !== 'Keine') {
                if (missingInSub.length === 0) {
                    subBadge = `<span style="background:rgba(16, 185, 129, 0.2); color:#10b981; border:1px solid rgba(16, 185, 129, 0.4); padding:2px 8px; border-radius:12px; font-size:0.75rem; font-weight:600;"><i class="fa-solid fa-circle-check"></i> Alle Teile im Lager</span>`;
                } else {
                    subBadge = `<span style="background:rgba(239, 68, 68, 0.2); color:#ef4444; border:1px solid rgba(239, 68, 68, 0.4); padding:2px 8px; border-radius:12px; font-size:0.75rem; font-weight:600;"><i class="fa-solid fa-circle-xmark"></i> ${missingInSub.length}/${subParts.length} Teile fehlen</span>`;
                }
            }

            const uHeaderTr = document.createElement('tr');
            uHeaderTr.className = 'sub-group-header';
            uHeaderTr.setAttribute('data-group', currentGroup);
            uHeaderTr.style.backgroundColor = 'var(--bg-main)';
            uHeaderTr.innerHTML = `<td colspan="100%"><div class="sticky-sub-group-header" style="display:inline-flex; align-items:center; gap: 20px; padding-left: 20px; border-bottom: 1px solid var(--border); padding-top:5px; padding-bottom:5px;">
                <span style="font-weight:600; font-size:0.9rem; color:var(--text-main); display:inline-flex; align-items:center; gap:8px;"><i class="fa-solid fa-folder-tree" style="margin-right:2px; color:var(--primary);"></i> ${currentSubGroup} ${subBadge}</span>
                <div style="font-size:0.8rem; font-weight:normal; display:flex; align-items:center; gap:5px;">Assembly Zeit: <input type="number" value="${aZeit}" style="width:50px; padding:2px; font-size:0.8rem; border-radius:4px; border:1px solid var(--border); background:var(--surface); color:var(--text-main);" oninput="updateUnterbaugruppe('${currentGroup}', '${currentSubGroup}', 'Assembly Zeit', this.value)"></div>
                <div style="font-size:0.8rem; font-weight:normal; display:flex; align-items:center; gap:5px;">Montage Zeit: <input type="number" value="${mZeit}" style="width:50px; padding:2px; font-size:0.8rem; border-radius:4px; border:1px solid var(--border); background:var(--surface); color:var(--text-main);" oninput="updateUnterbaugruppe('${currentGroup}', '${currentSubGroup}', 'Montage Zeit', this.value)"></div>
                <div style="font-size:0.8rem; font-weight:normal; display:flex; align-items:center; gap:5px;">Status: 
                    <select style="padding:2px; font-size:0.8rem; border-radius:4px; border:1px solid var(--border); background:var(--surface); color:var(--text-main);" onchange="updateUnterbaugruppe('${currentGroup}', '${currentSubGroup}', 'Unterbaugruppen-Status', this.value)">
                        <option value="Ausstehend" ${uStatus==='Ausstehend'?'selected':''}>Ausstehend</option>
                        <option value="Im Lager" ${uStatus==='Im Lager'?'selected':''}>Im Lager</option>
                        <option value="Assembled" ${uStatus==='Assembled'?'selected':''}>Assembled</option>
                        <option value="Montiert" ${uStatus==='Montiert'?'selected':''}>Montiert</option>
                    </select>
                </div>
            </div></td>`;
            tbody.appendChild(uHeaderTr);
        }

        const tr = document.createElement('tr');
        tr.className = 'bauteil-row ' + (subRowIdx % 2 === 0 ? 'zebra-odd' : 'zebra-even');
        tr.setAttribute('data-group', currentGroup);
        tr.setAttribute('data-subgroup', currentSubGroup !== 'Keine' ? currentSubGroup : '');
        let normSearchText = '';
        try {
            let parsedNorm = JSON.parse(row['Benötigte Normteile'] || '[]');
            if (Array.isArray(parsedNorm)) normSearchText = parsedNorm.map(n => `${n.cat || ''} ${n.name || ''}`).join(' ');
        } catch (e) {}
        tr.setAttribute('data-normsearch', normSearchText);
        subRowIdx++;
        let html = '';
        
        bauteileColumns.forEach(col => {
            if (col === 'Assembly Zeit' || col === 'Montage Zeit' || col === 'Unterbaugruppen-Status') return;
            let val = row[col] || '';
            if (col === 'Fertiger / Firma') {
                let groupedSuppliers = {};
                lieferantenData.forEach(l => {
                    let vf = l["Fertigungsverfahren"] || 'Sonstiges';
                    let name = l["Firma (Fertiger)"];
                    if (name && name.trim() !== "") {
                        if (!groupedSuppliers[vf]) groupedSuppliers[vf] = [];
                        groupedSuppliers[vf].push(name);
                    }
                });
                
                let opts = `<option value="">- Kein Fertiger -</option>`;
                let sortedVf = Object.keys(groupedSuppliers).sort();
                sortedVf.forEach(vf => {
                    opts += `<optgroup label="${vf}">`;
                    let sortedNames = groupedSuppliers[vf].sort();
                    sortedNames.forEach(s => {
                        opts += `<option value="${s}" ${val === s ? 'selected' : ''}>${s}</option>`;
                    });
                    opts += `</optgroup>`;
                });
                
                opts += `<option value="ADD_NEW">+ Neuen Fertiger hinzufügen...</option>`;
                
                html += `<td><select onchange="if(this.value==='ADD_NEW'){ this.value='${val}'; openAddLieferantModal(); } else { updateB(${index}, '${col}', this.value); }">${opts}</select></td>`;
            } else if (col === 'Dringlichkeit') {
                let c = val === 'Hoch' ? 'badge-hoch' : val === 'Mittel' ? 'badge-mittel' : 'badge-niedrig';
                html += `<td><select class="badge-status ${c}" onchange="updateB(${index}, '${col}', this.value); renderBauteile();">
                    <option value="Hoch" ${val==='Hoch'?'selected':''}>Hoch</option>
                    <option value="Mittel" ${val==='Mittel'?'selected':''}>Mittel</option>
                    <option value="Niedrig" ${val==='Niedrig'?'selected':''}>Niedrig</option>
                </select></td>`;
            } else if (col === 'Status') {
                let c = 'badge-hoch';
                if(['Assembled', 'Fertig montiert'].includes(val)) c = 'badge-niedrig';
                else if(['Bestellt', 'In Fertigung', 'In Lieferung', 'Im Lager'].includes(val)) c = 'badge-mittel';
                html += `<td><select class="badge-status ${c}" onchange="updateB(${index}, '${col}', this.value); renderBauteile();">
                    <option value="Nicht begonnen" ${val==='Nicht begonnen'?'selected':''}>Nicht begonnen</option>
                    <option value="Designing" ${val==='Designing'?'selected':''}>Designing</option>
                    <option value="Fertigungszeichnung" ${val==='Fertigungszeichnung'?'selected':''}>Fertigungszeichnung</option>
                    <option value="Kontrolle" ${val==='Kontrolle'?'selected':''}>Kontrolle</option>
                    <option value="Zu bestellen" ${val==='Zu bestellen'?'selected':''}>Zu bestellen</option>
                    <option value="Bestellt" ${val==='Bestellt'?'selected':''}>Bestellt</option>
                    <option value="In Fertigung" ${val==='In Fertigung'?'selected':''}>In Fertigung</option>
                    <option value="In Lieferung" ${val==='In Lieferung'?'selected':''}>In Lieferung</option>
                    <option value="Im Lager" ${val==='Im Lager'?'selected':''}>Im Lager</option>
                    <option value="Assembled" ${val==='Assembled'?'selected':''}>Assembled</option>
                    <option value="Fertig montiert" ${val==='Fertig montiert'?'selected':''}>Fertig montiert</option>
                </select></td>`;
            } else if (col.toLowerCase().includes('assembly') || col.toLowerCase().includes('montage') || col.toLowerCase().includes('fertigung') || col.toLowerCase().includes('kontroll')) {
                html += `<td><input type="number" value="${val}" onchange="updateB(${index}, '${col}', this.value); partialUpdateBauteile(${index});"></td>`;
            } else if (col === 'Benötigte Normteile') {
                let count = 0;
                try { count = JSON.parse(val || '[]').length; } catch(e){}
                html += `<td><button class="add-btn" onclick="openModal(${index})" style="width:100%; white-space:nowrap;"><i class="fa-solid fa-nut"></i> ${count} Typen</button></td>`;
            } else if (col === 'Baugruppe') {
                html += `<td><input type="text" list="baugruppenList" value="${val}" onchange="updateB(${index}, '${col}', this.value); partialUpdateBauteile(${index});"></td>`;
            } else if (col === 'Unterbaugruppe') {
                let mw = 'min-width: 150px;';
                html += `<td><input type="text" list="unterbaugruppenList" style="${mw}" value="${val}" onfocus="updateSubGroupSuggestionsForTable(${index})" onchange="updateB(${index}, '${col}', this.value); partialUpdateBauteile(${index});"></td>`;
            } else if (col === 'Material') {
                let safeMat = String(val || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
                html += `<td><input type="text" list="materialList" placeholder="Material..." style="min-width: 135px;" value="${safeMat}" onfocus="updateMaterialSuggestions()" oninput="updateB(${index}, 'Material', this.value); updateMaterialSuggestions();" onchange="updateB(${index}, 'Material', this.value); updateMaterialSuggestions(); partialUpdateBauteile(${index});"></td>`;
            } else if (col.toLowerCase().includes('(check)')) {
                let isChecked = val === 'true' || val === true || val === 'Ja' || val === '1';
                html += `<td style="text-align:center;"><input type="checkbox" ${isChecked ? 'checked' : ''} onchange="updateB(${index}, '${col}', this.checked ? 'true' : 'false'); partialUpdateBauteile(${index});" style="width:20px; height:20px; cursor:pointer;"></td>`;
            } else {
                let type = 'text';
                let isTextarea = false;
                let lowerCol = col.toLowerCase();
                
                if (isBauteilDateCol(col)) type = 'date';
                else if (lowerCol.includes('(zahl)') || lowerCol === 'bestand') type = 'number';
                
                if (lowerCol.includes('(langtext)') || lowerCol.includes('notiz') || lowerCol.includes('beschreibung') || lowerCol.includes('text') || lowerCol.includes('info') || lowerCol.includes('link')) {
                    isTextarea = true;
                }

                if (isTextarea) {
                    let displayVal = col === 'Notizen' ? stripBauteilNotizenMeta(val) : val;
                    html += `<td><textarea rows="1" onchange="updateB(${index}, '${col}', this.value); partialUpdateBauteile(${index});" ondblclick="openTextModal('bauteile', ${index}, '${col}')">${displayVal}</textarea></td>`;
                } else {
                    let mw = col === 'Bauteil-Name' ? 'min-width: 250px;' : '';
                    let sClass = col === 'Bauteil-Name' ? ' class="sticky-col-main"' : '';
                    html += `<td${sClass}><input type="${type}" style="${mw}" value="${val}" onchange="updateB(${index}, '${col}', this.value); partialUpdateBauteile(${index});" ondblclick="if(this.type==='text') openTextModal('bauteile', ${index}, '${col}')"></td>`;
                }
            }
            
            if (col === 'Status') {
                let dates = calculateDates(row);
                html += `<td id="date-kontrolle-${index}" class="readonly" style="color:var(--warning)">${dates.kontrolle.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})}</td>`;
                html += `<td id="date-abschick-${index}" class="readonly" style="color:var(--danger)">${dates.abschickdatum.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})}</td>`;
                html += `<td id="date-liefer-${index}" class="readonly">${dates.lieferdatum.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})}</td>`;
            }
        });
        let d = calculateDates(row);
        let s = row["Status"] || 'Nicht begonnen';
        if (getPartCriticalInfo(row, d)) tr.setAttribute('data-critical', 'true');
        tr.setAttribute('data-status', s);
        tr.setAttribute('data-owner', (row["Verantwortlich"] || '').trim());

        if (row['Status'] === 'Fertig montiert') {
            tr.style.opacity = '0.4';
        }
        html += `<td><button class="delete-btn" onclick="delB(${index})"><i class="fa-solid fa-trash"></i></button></td>`;
        tr.innerHTML = html;
        tbody.appendChild(tr);
    });
    // Apply collapsed groups, zebra contrast, owner/material filter options, and active filters
    updateMaterialSuggestions();
    updateBauteileOwnerSuggestions();
    updateToggleAllGroupsBtn();
    filterBauteile();
}

function isStandardLCol(col) {
    return ['Fertigungsverfahren', 'Firma (Fertiger)', 'Teile / Komponenten (ct8)', 'Email', 'Webseite', 'Notizen', 'Kontakt & Notizen', 'Zusammenarbeit', 'Typ', 'Status Saison', 'Saison Status', 'Bestätigt für Saison', 'Bestätigt für Saison (Check)'].includes(col);
}

function renderLieferanten() {
    const thead = document.getElementById('lieferantenHead');
    const tbody = document.getElementById('lieferantenBody');
    
    // Head
    let headHtml = '<tr>';
    lieferantenColumns.forEach(col => {
        if (col === 'Typ') return;
        let isSaisonCol = col === 'Status Saison' || col === 'Saison Status' || col === 'Bestätigt für Saison' || col === 'Bestätigt für Saison (Check)';
        let sStyle = col === 'Teile / Komponenten (ct8)' ? ' style="min-width: 250px;"' : (isSaisonCol ? ' style="min-width: 155px; text-align: center;"' : '');
        let isFirst = col === 'Fertigungsverfahren';
        let colTitle = displayCol(col);
        if (isSaisonCol) {
            colTitle = `<span title="Status für aktuelle Saison (Offen, Angefragt, Bestätigt, Abgesagt)"><i class="fa-solid fa-flag" style="color:#6366f1; margin-right:4px;"></i>Status Saison</span>`;
        }
        headHtml += `<th${sStyle}>
            <div style="display:flex; justify-content:space-between; align-items:center;">
                ${!isFirst ? `<button style="background:none;border:none;color:inherit;cursor:pointer;opacity:0.4;padding:0 4px;" onclick="moveCol('lieferanten', '${col}', -1)"><i class="fa-solid fa-caret-left"></i></button>` : '<span></span>'}
                <span style="flex-grow:1; text-align:center;">${colTitle}</span>
                <div style="white-space:nowrap;">
                    ${!isFirst ? `<button style="background:none;border:none;color:inherit;cursor:pointer;opacity:0.4;padding:0 4px;" onclick="moveCol('lieferanten', '${col}', 1)"><i class="fa-solid fa-caret-right"></i></button>` : ''}
                    ${!isStandardLCol(col) ? `<button class="delete-btn" style="padding:2px; font-size:10px; margin-left:4px;" onclick="delLieferantColumn('${col}')"><i class="fa-solid fa-xmark"></i></button>` : ''}
                </div>
            </div>
        </th>`;
        if (col === 'Teile / Komponenten (ct8)') {
            headHtml += `<th style="min-width: 250px;">Aktuelle Zuordnung der Teile</th>`;
        }
    });
    headHtml += `<th></th></tr>`;
    thead.innerHTML = headHtml;

    // Body - group by Typ
    tbody.innerHTML = '';
    const typOrder = ['Sponsoren', 'Zulieferer', 'Mögliche Sponsoren', ''];
    const typLabels = {
        'Sponsoren': '⭐ Sponsoren',
        'Zulieferer': '🔧 Zulieferer (nicht gesponsort)',
        'Mögliche Sponsoren': '💡 Mögliche Sponsoren',
        '': '📋 Sonstige'
    };
    const typColors = {
        'Sponsoren': '#6366f1',
        'Zulieferer': '#0ea5e9',
        'Mögliche Sponsoren': '#f59e0b',
        '': '#475569'
    };

    // Sort by Typ order then by name
    let sorted = [...lieferantenData].map((row, index) => ({row, index})).sort((a, b) => {
        let tA = a.row['Typ'] || '';
        let tB = b.row['Typ'] || '';
        let oA = typOrder.indexOf(tA); if (oA === -1) oA = 99;
        let oB = typOrder.indexOf(tB); if (oB === -1) oB = 99;
        if (oA !== oB) return oA - oB;
        return (a.row['Firma (Fertiger)'] || '').localeCompare(b.row['Firma (Fertiger)'] || '');
    });

    let currentTyp = '__NONE__';
    let lRowIdx = 0;
    sorted.forEach(({row, index}) => {
        let typ = row['Typ'] || '';
        let currentSaison = row['Status Saison'] || '';
        let isConfirmed = currentSaison === 'Bestätigt' || row['Bestätigt für Saison (Check)'] === 'true' || row['Bestätigt für Saison (Check)'] === true;
        
        if (typ !== currentTyp) {
            currentTyp = typ;
            lRowIdx = 0;
            const hiddenColsCount = lieferantenColumns.includes('Typ') ? 1 : 0;
            const colCount = lieferantenColumns.length - hiddenColsCount + 2; // +2 for computed col + delete
            const headerTr = document.createElement('tr');
            headerTr.className = 'group-header';
            const color = typColors[typ] || '#475569';
            const label = typLabels[typ] || typ;
            
            let extraBadge = '';
            if (typ === 'Sponsoren') {
                let sponList = lieferantenData.filter(l => (l['Typ'] || '') === 'Sponsoren');
                let confCount = sponList.filter(l => normalizeSaisonStatus(l['Status Saison']) === 'Bestätigt').length;
                let angCount = sponList.filter(l => normalizeSaisonStatus(l['Status Saison']) === 'Angefragt').length;
                let abgCount = sponList.filter(l => normalizeSaisonStatus(l['Status Saison']) === 'Abgesagt').length;
                let offenCount = sponList.filter(l => normalizeSaisonStatus(l['Status Saison']) === 'Offen').length;
                extraBadge = `<span style="font-size:0.75rem; font-weight:600; display:inline-flex; gap:6px; margin-left:12px; align-items:center;">
                    <span style="background:rgba(34, 197, 94, 0.2); color:#4ade80; border:1px solid rgba(34, 197, 94, 0.4); padding:2px 8px; border-radius:12px;" title="Bestätigt für Saison"><i class="fa-solid fa-circle-check"></i> ${confCount} Bestätigt</span>
                    ${angCount > 0 ? `<span style="background:rgba(245, 158, 11, 0.2); color:#fbbf24; border:1px solid rgba(245, 158, 11, 0.4); padding:2px 8px; border-radius:12px;" title="Angefragt für Saison"><i class="fa-solid fa-clock"></i> ${angCount} Angefragt</span>` : ''}
                    ${abgCount > 0 ? `<span style="background:rgba(239, 68, 68, 0.2); color:#f87171; border:1px solid rgba(239, 68, 68, 0.4); padding:2px 8px; border-radius:12px;" title="Abgesagt"><i class="fa-solid fa-circle-xmark"></i> ${abgCount} Abgesagt</span>` : ''}
                    ${offenCount > 0 ? `<span style="background:rgba(100, 116, 139, 0.2); color:#94a3b8; border:1px solid rgba(100, 116, 139, 0.4); padding:2px 8px; border-radius:12px;" title="Offen"><i class="fa-regular fa-circle"></i> ${offenCount} Offen</span>` : ''}
                </span>`;
            } else if (typ === 'Mögliche Sponsoren') {
                let mList = lieferantenData.filter(l => (l['Typ'] || '') === 'Mögliche Sponsoren');
                let confCount = mList.filter(l => normalizeSaisonStatus(l['Status Saison']) === 'Bestätigt').length;
                let angCount = mList.filter(l => normalizeSaisonStatus(l['Status Saison']) === 'Angefragt').length;
                let abgCount = mList.filter(l => normalizeSaisonStatus(l['Status Saison']) === 'Abgesagt').length;
                let offenCount = mList.filter(l => normalizeSaisonStatus(l['Status Saison']) === 'Offen').length;
                if (confCount > 0 || angCount > 0 || abgCount > 0) {
                    extraBadge = `<span style="font-size:0.75rem; font-weight:600; display:inline-flex; gap:6px; margin-left:12px; align-items:center;">
                        ${confCount > 0 ? `<span style="background:rgba(34, 197, 94, 0.2); color:#4ade80; border:1px solid rgba(34, 197, 94, 0.4); padding:2px 8px; border-radius:12px;"><i class="fa-solid fa-circle-check"></i> ${confCount} Bestätigt</span>` : ''}
                        ${angCount > 0 ? `<span style="background:rgba(245, 158, 11, 0.2); color:#fbbf24; border:1px solid rgba(245, 158, 11, 0.4); padding:2px 8px; border-radius:12px;"><i class="fa-solid fa-clock"></i> ${angCount} Angefragt</span>` : ''}
                        ${abgCount > 0 ? `<span style="background:rgba(239, 68, 68, 0.2); color:#f87171; border:1px solid rgba(239, 68, 68, 0.4); padding:2px 8px; border-radius:12px;"><i class="fa-solid fa-circle-xmark"></i> ${abgCount} Abgesagt</span>` : ''}
                    </span>`;
                }
            }
            
            headerTr.innerHTML = `<td colspan="${colCount}"><div class="sticky-group-header" style="color:${color}; border-left:3px solid ${color}; padding-left:12px; display:flex; align-items:center;">${label} ${extraBadge}</div></td>`;
            tbody.appendChild(headerTr);
        }
        const tr = document.createElement('tr');
        tr.className = 'lieferant-row ' + (lRowIdx % 2 === 0 ? 'zebra-odd' : 'zebra-even');
        lRowIdx++;
        tr.setAttribute('data-sponsor-status', currentSaison);
        tr.setAttribute('data-sponsor-confirmed', isConfirmed ? 'true' : 'false');
        tr.setAttribute('data-typ', typ);
        
        let html = '';
        lieferantenColumns.forEach(col => {
            if (col === 'Typ') return;
            let val = row[col] || '';
            if (col === 'Zusammenarbeit') {
                const optionen = ['', 'Zufrieden', 'Können mehr machen', 'Wollen weniger machen'];
                const farben = {
                    '': '#475569',
                    'Zufrieden': '#16a34a',
                    'Können mehr machen': '#4ade80',
                    'Wollen weniger machen': '#dc2626'
                };
                const ampel = { '': '⚪', 'Zufrieden': '🟢', 'Können mehr machen': '🟩', 'Wollen weniger machen': '🔴' };
                let farbe = farben[val] || farben[''];
                let opts = optionen.map(o => `<option value="${o}" ${val === o ? 'selected' : ''}>${ampel[o]} ${o}</option>`).join('');
                html += `<td style="text-align:center;"><select style="background:${farbe}22; color:${farbe}; border:1.5px solid ${farbe}; border-radius:6px; padding:4px 8px; font-weight:600; cursor:pointer;" onchange="updateL(${index}, '${col}', this.value); renderLieferanten();">${opts}</select></td>`;
            } else if (col === 'Firma (Fertiger)') {
                let typ = row['Typ'] || '';
                let typOpts = ['Sponsoren', 'Zulieferer', 'Mögliche Sponsoren', ''].map(t => `<option value="${t}" ${typ === t ? 'selected' : ''}>${t === '' ? '📋 Sonstige' : (t === 'Sponsoren' ? '⭐ Sponsoren' : (t === 'Zulieferer' ? '🔧 Zulieferer' : '💡 Mögliche Sponsoren'))}</option>`).join('');
                
                let nameStyle = 'font-weight:bold;';
                if (currentSaison === 'Bestätigt') nameStyle += ' color:#4ade80;';
                else if (currentSaison === 'Angefragt') nameStyle += ' color:#fbbf24;';
                else if (currentSaison === 'Abgesagt') nameStyle += ' color:#f87171; text-decoration:line-through; opacity:0.75;';
                
                html += `<td>
                    <div style="display:flex; flex-direction:column; gap:4px;">
                        <input type="text" value="${val}" onchange="updateL(${index}, '${col}', this.value); renderBauteile(); renderLieferanten();" style="${nameStyle}">
                        <select style="font-size:0.7rem; padding:3px; border-radius:4px; border:1px solid var(--border); background:var(--bg-dark); color:var(--text-muted); cursor:pointer;" onchange="updateL(${index}, 'Typ', this.value); renderLieferanten();" title="Kategorie ändern">
                            ${typOpts}
                        </select>
                    </div>
                </td>`;
            } else if (col === 'Status Saison' || col === 'Saison Status' || col === 'Bestätigt für Saison' || col === 'Bestätigt für Saison (Check)') {
                const sOptions = ['Offen', 'Angefragt', 'Bestätigt', 'Abgesagt'];
                const sFarben = {
                    'Offen': '#64748b',
                    'Angefragt': '#f59e0b',
                    'Bestätigt': '#16a34a',
                    'Abgesagt': '#dc2626'
                };
                const sIcons = {
                    'Offen': '⚪ Offen',
                    'Angefragt': '⏳ Angefragt',
                    'Bestätigt': '✅ Bestätigt',
                    'Abgesagt': '❌ Abgesagt'
                };
                let sFarbe = sFarben[currentSaison] || sFarben['Offen'];
                let sOpts = sOptions.map(o => `<option value="${o}" ${currentSaison === o ? 'selected' : ''}>${sIcons[o] || o}</option>`).join('');
                html += `<td style="text-align:center; min-width:145px;">
                    <select style="background:${sFarbe}22; color:${sFarbe}; border:1.5px solid ${sFarbe}; border-radius:6px; padding:4px 8px; font-weight:600; cursor:pointer;" onchange="updateSaisonStatus(${index}, this.value)">
                        ${sOpts}
                    </select>
                </td>`;
            } else if (col.toLowerCase().includes('(check)')) {
                let isChecked = val === 'true' || val === true || val === 'Ja' || val === '1';
                html += `<td style="text-align:center;"><input type="checkbox" ${isChecked ? 'checked' : ''} onchange="updateL(${index}, '${col}', this.checked ? 'true' : 'false'); renderLieferanten();" style="width:20px; height:20px; cursor:pointer;"></td>`;
            } else {
                let type = 'text';
                let isTextarea = false;
                let lowerCol = col.toLowerCase();
                
                if (lowerCol.includes('(datum)') || lowerCol.includes('date') || lowerCol.includes('deadline')) type = 'date';
                else if (lowerCol.includes('(zahl)') || lowerCol === 'bestand') type = 'number';
                
                if (lowerCol.includes('(langtext)') || lowerCol.includes('notiz') || lowerCol.includes('beschreibung') || lowerCol.includes('text') || lowerCol.includes('info') || lowerCol.includes('link') || col === 'Teile / Komponenten (ct8)') {
                    isTextarea = true;
                }

                if (isTextarea) {
                    let r = col === 'Teile / Komponenten (ct8)' ? '2' : '1';
                    let displayVal = val;
                    if (col === 'Notizen') {
                        displayVal = (val || '').replace(/<!--saison:(.*?)-->/g, '').replace(/\[Saison: (.*?)\]/g, '').trim();
                    }
                    html += `<td><textarea rows="${r}" style="white-space: pre-wrap;" onchange="updateL(${index}, '${col}', this.value)" ondblclick="openTextModal('lieferanten', ${index}, '${col}')">${displayVal}</textarea></td>`;
                } else {
                    let sClass = col === "Firma (Fertiger)" ? ' class="sticky-col-main"' : "";
                    html += `<td${sClass}><input type="${type}" value="${val}" onchange="updateL(${index}, '${col}', this.value)" ondblclick="if(this.type==='text') openTextModal('lieferanten', ${index}, '${col}')"></td>`;
                }
            }
            
            if (col === 'Teile / Komponenten (ct8)') {
                let assigned = bauteileData
                    .filter(b => b["Fertiger / Firma"] === row["Firma (Fertiger)"] && row["Firma (Fertiger)"].trim() !== "")
                    .map(b => b["Bauteil-Name"])
                    .filter(n => n && n.trim() !== "")
                    .join(", ");
                html += `<td class="calculated-list">${assigned}</td>`;
            }
        });
        html += `<td><button class="delete-btn" onclick="delL(${index})"><i class="fa-solid fa-trash"></i></button></td>`;
        tr.innerHTML = html;
        tbody.appendChild(tr);
    });
    
    // Re-apply active search/filters after render
    let searchInput = document.getElementById('lieferantenSearch');
    if ((searchInput && searchInput.value.trim() !== '') || currentSponsorFilter !== 'all') {
        filterLieferanten();
    }
}

window.updateSaisonStatus = function(index, newStatus) {
    pushHistory();
    if (!lieferantenData[index]) return;
    newStatus = normalizeSaisonStatus(newStatus);
    lieferantenData[index]['Status Saison'] = newStatus;
    lieferantenData[index]['Bestätigt für Saison (Check)'] = newStatus === 'Bestätigt' ? 'true' : 'false';
    
    let firma = lieferantenData[index]['Firma (Fertiger)'] || '';
    if (firma) {
        localStorage.setItem('spon_status_' + firma, newStatus);
        localStorage.setItem('spon_conf_' + firma, newStatus === 'Bestätigt' ? 'true' : 'false');
    }
    
    // Check if Supabase column exists
    let hasCol = supabaseLieferantenColumns && (
        supabaseLieferantenColumns.includes('Status Saison') || 
        supabaseLieferantenColumns.includes('Saison Status') || 
        supabaseLieferantenColumns.includes('Bestätigt für Saison') ||
        supabaseLieferantenColumns.includes('Bestätigt für Saison (Check)')
    );
    
    if (!hasCol) {
        let notes = lieferantenData[index]['Notizen'] || '';
        let clean = notes.replace(/<!--saison:(.*?)-->/g, '').replace(/\[Saison: (.*?)\]/g, '').trim();
        lieferantenData[index]['Notizen'] = newStatus !== 'Offen' ? (clean ? clean + ` <!--saison:${newStatus}-->` : `<!--saison:${newStatus}-->`) : clean;
    }
    
    markDirty();
    renderLieferanten();
};

window.updateSponsorConfirmed = function(index, isChecked) {
    updateSaisonStatus(index, isChecked ? 'Bestätigt' : '');
};

// Helper to determine order date for a part
function getOrderDate(part, dates) {
    if (!part) return new Date();
    let keys = Object.keys(part);
    let explicitKey = keys.find(k => {
        let lc = k.toLowerCase();
        return lc.includes('bestelldatum') || lc.includes('bestellt am') || lc.includes('order date');
    });
    if (explicitKey && part[explicitKey]) {
        let val = part[explicitKey];
        if (typeof val === 'string' && val.includes('.')) {
            let p = val.split('.');
            if (p.length === 3) val = `${p[2]}-${p[1]}-${p[0]}`;
        }
        let d = new Date(val);
        if (!isNaN(d.getTime())) return d;
    }
    if (dates && dates.abschickdatum) return dates.abschickdatum;
    return calculateDates(part).abschickdatum;
}

const STATUS_PROGRESS_WEIGHTS = {
    'Nicht begonnen': 0,
    'Designing': 0.10,
    'Fertigungszeichnung': 0.25,
    'Kontrolle': 0.40,
    'Zu bestellen': 0.45,
    'Bestellt': 0.50,
    'In Fertigung': 0.60,
    'In Lieferung': 0.75,
    'Im Lager': 0.80,
    'Assembled': 0.90,
    'Fertig montiert': 1.00
};

const PROGRESS_PHASES = [
    { label: 'Fertig / Assembled', statuses: ['Fertig montiert', 'Assembled'], color: '#10b981', bg: 'linear-gradient(90deg, #10b981, #059669)' },
    { label: 'Im Lager', statuses: ['Im Lager'], color: '#06b6d4', bg: 'linear-gradient(90deg, #06b6d4, #0891b2)' },
    { label: 'Fertigung / Lieferung', statuses: ['In Lieferung', 'In Fertigung'], color: '#3b82f6', bg: 'linear-gradient(90deg, #3b82f6, #2563eb)' },
    { label: 'Bestellt (50%)', statuses: ['Bestellt'], color: '#f97316', bg: 'linear-gradient(90deg, #f97316, #ea580c)' },
    { label: 'Kontrolle / Zu bestellen', statuses: ['Zu bestellen', 'Kontrolle'], color: '#eab308', bg: 'linear-gradient(90deg, #eab308, #ca8a04)' },
    { label: 'CAD / Design', statuses: ['Fertigungszeichnung', 'Designing'], color: '#a855f7', bg: 'linear-gradient(90deg, #a855f7, #7c3aed)' }
];

function calculateWeightedProgress(parts) {
    const total = Array.isArray(parts) ? parts.length : 0;
    if (total === 0) {
        return { total: 0, percent: 0, exactPercent: 0, completedCount: 0, inWorkCount: 0, notStartedCount: 0, segments: [] };
    }

    let weightedSum = 0;
    let completedCount = 0;
    let inWorkCount = 0;
    let notStartedCount = 0;

    parts.forEach(p => {
        let s = p["Status"] || 'Nicht begonnen';
        let w = STATUS_PROGRESS_WEIGHTS[s] !== undefined ? STATUS_PROGRESS_WEIGHTS[s] : 0;
        weightedSum += w;
        if (['Assembled', 'Fertig montiert'].includes(s)) completedCount++;
        else if (w > 0) inWorkCount++;
        else notStartedCount++;
    });

    const exactPercent = (weightedSum / total) * 100;
    const segments = PROGRESS_PHASES.map(phase => {
        let count = 0;
        let phaseWeightSum = 0;
        parts.forEach(p => {
            let s = p["Status"] || 'Nicht begonnen';
            if (phase.statuses.includes(s)) {
                count++;
                phaseWeightSum += (STATUS_PROGRESS_WEIGHTS[s] || 0);
            }
        });
        let widthPct = (phaseWeightSum / total) * 100;
        return {
            ...phase,
            count,
            widthPct
        };
    }).filter(seg => seg.count > 0);

    return {
        total,
        percent: Math.round(exactPercent),
        exactPercent,
        completedCount,
        inWorkCount,
        notStartedCount,
        segments
    };
}

// Dashboard Logic
function updateDashboard() {
    const totalParts = bauteileData.length;
    if (totalParts === 0) return;

    // 1. Weighted Multi-Color Progress
    const prog = calculateWeightedProgress(bauteileData);
    document.getElementById('progressPercent').innerText = prog.percent;

    const progressBarBg = document.getElementById('progressBarBg');
    if (progressBarBg) {
        if (prog.segments.length === 0) {
            progressBarBg.innerHTML = `<div class="progress-seg" style="width:0%;"></div>`;
        } else {
            progressBarBg.innerHTML = prog.segments.map(seg => {
                let shareStr = seg.widthPct.toFixed(1).replace('.', ',');
                let clickStatus = seg.statuses[0].replace(/'/g, "\\'");
                return `<div class="progress-seg" onclick="openStatusModal('${clickStatus}')" style="width:${seg.widthPct.toFixed(3)}%; background:${seg.bg};" title="${seg.label}: ${seg.count} Bauteil${seg.count === 1 ? '' : 'e'} (+${shareStr}% Gesamtfortschritt)"></div>`;
            }).join('');
        }
    }

    const breakdownEl = document.getElementById('progressBreakdown');
    if (breakdownEl) {
        let chipsHtml = prog.segments.map(seg => {
            let shareStr = seg.widthPct.toFixed(1).replace('.', ',');
            let clickStatus = seg.statuses[0].replace(/'/g, "\\'");
            return `<span class="progress-chip" onclick="openStatusModal('${clickStatus}')" style="cursor:pointer;" title="${seg.label}: ${seg.count} Bauteil${seg.count === 1 ? '' : 'e'} (+${shareStr}%)">
                <span class="progress-dot" style="background:${seg.color};"></span>
                <span><strong>${seg.count}×</strong> ${seg.label} <span style="opacity:0.75;">(+${shareStr}%)</span></span>
            </span>`;
        }).join('');
        if (prog.notStartedCount > 0) {
            chipsHtml += `<span class="progress-chip" onclick="openStatusModal('Nicht begonnen')" style="cursor:pointer; opacity:0.65;" title="Noch nicht begonnen (0%)">
                <span class="progress-dot" style="background:#475569;"></span>
                <span><strong>${prog.notStartedCount}×</strong> Offen</span>
            </span>`;
        }
        breakdownEl.innerHTML = chipsHtml;
    }

    const exactStr = prog.exactPercent.toFixed(1).replace('.', ',');
    document.getElementById('progressDetails').innerText = `${prog.completedCount} von ${totalParts} fertig montiert · ${prog.inWorkCount} in Arbeit/Bestellung (${exactStr}% gewichtet)`;

    // 2. Status Breakdown
    const allStatuses = ['Nicht begonnen', 'Designing', 'Fertigungszeichnung', 'Kontrolle', 'Zu bestellen', 'Bestellt', 'In Fertigung', 'In Lieferung', 'Im Lager', 'Assembled', 'Fertig montiert'];
    let statHtml = '';

    allStatuses.forEach(s => {
        let count = bauteileData.filter(b => b["Status"] === s).length;
        let cClass = 'status-nicht'; 
        if (['Assembled', 'Fertig montiert'].includes(s)) cClass = 'status-erl'; 
        else if (['Bestellt', 'In Fertigung', 'In Lieferung', 'Im Lager'].includes(s)) cClass = 'status-fert'; 

        let escapedStatus = s.replace(/'/g, "\\'");
        statHtml += `
            <div class="status-item ${cClass}" onclick="openStatusModal('${escapedStatus}')" title="Klicken, um ${count} Bauteile in den Kategorien anzuzeigen">
                <span>${s}</span>
                <div style="display:flex; align-items:center; gap:6px;">
                    <strong>${count}</strong>
                    <i class="fa-solid fa-chevron-right" style="font-size:0.7rem; opacity:0.4;"></i>
                </div>
            </div>
        `;
    });

    document.getElementById('statusList').innerHTML = statHtml;

    // 3. Critical 4 Weeks (Designing)
    const today = new Date();
    const fourWeeks = new Date();
    fourWeeks.setDate(today.getDate() + 28);

    let criticalDesignHtml = '';
    let designCount = 0;

    let partsWithDates = bauteileData.map(b => {
        let dates = calculateDates(b);
        return { ...b, dates };
    }).sort((a,b) => a.dates.kontrolle - b.dates.kontrolle);

    let activeParts = partsWithDates.filter(p => ['Nicht begonnen', 'Designing', 'Fertigungszeichnung', 'Kontrolle'].includes(p["Status"]));

    activeParts.forEach((part) => {
        let dKontrolle = part.dates.kontrolle;
        let within4Weeks = (dKontrolle >= today && dKontrolle <= fourWeeks) || (dKontrolle < today);

        if (designCount < 15 || within4Weeks) {
            designCount++;
            let dK_noTime = new Date(dKontrolle);
            dK_noTime.setHours(0,0,0,0);
            let today_noTime = new Date(today);
            today_noTime.setHours(0,0,0,0);
            let diffDays = Math.ceil((dK_noTime - today_noTime) / (1000 * 60 * 60 * 24));
            
            let isAlarm = (diffDays < 0);
            let isWarning = (diffDays >= 0 && diffDays <= 7);
            let isWithin4Weeks = (diffDays > 7 && diffDays <= 28);
            
            let cDateStr = diffDays < 0 ? `<span style="color:var(--danger);font-weight:bold">${dKontrolle.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})} <span style="font-size:0.75rem;">(${diffDays} T)</span></span>` : 
                           (diffDays <= 7 ? `<span style="color:var(--warning);font-weight:bold">${dKontrolle.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})} <span style="font-size:0.75rem;">(${diffDays} T)</span></span>` : 
                           `<span>${dKontrolle.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})} <span style="font-size:0.75rem;color:var(--text-muted);">(${diffDays} T)</span></span>`);
            let rowStyle = isAlarm ? ` style="background-color: rgba(239, 68, 68, 0.15);"` : (isWarning ? ` style="background-color: rgba(245, 158, 11, 0.12);"` : ``);
            let nameStyle = isAlarm ? ` style="color: var(--danger);"` : (isWarning ? ` style="color: var(--warning);"` : ``);

            let badge = '';
            if (isAlarm) badge = ` <span style="background: rgba(239, 68, 68, 0.2); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.4); font-size: 0.65rem; padding: 1px 5px; border-radius: 3px; font-weight: bold; margin-left: 6px;"><i class="fa-solid fa-triangle-exclamation"></i> Überfällig</span>`;
            else if (isWarning) badge = ` <span style="background: rgba(245, 158, 11, 0.2); color: #f59e0b; border: 1px solid rgba(245, 158, 11, 0.4); font-size: 0.65rem; padding: 1px 5px; border-radius: 3px; font-weight: bold; margin-left: 6px;"><i class="fa-solid fa-clock"></i> Dringend</span>`;
            else if (isWithin4Weeks) badge = ` <span style="background: rgba(99, 102, 241, 0.2); color: #a5b4fc; border: 1px solid rgba(99, 102, 241, 0.4); font-size: 0.65rem; padding: 1px 5px; border-radius: 3px; font-weight: bold; margin-left: 6px;">< 4 Wochen</span>`;

            let pName = part["Bauteil-Name"] || 'Unbenannt';
            let escapedName = pName.replace(/'/g, "\\'").replace(/"/g, "&quot;");
            criticalDesignHtml += `
                <tr${rowStyle}>
                    <td${nameStyle}><a href="javascript:void(0)" onclick="jumpToBauteil('${escapedName}')" style="color:inherit; text-decoration:none; display:inline-block; border-bottom: 1px dashed currentcolor;"><strong>${pName}</strong></a>${badge}</td>
                    <td>${cDateStr}</td>
                </tr>
            `;
        }
    });

    // 4. Unterbaugruppen Logic (Wartet auf Teile, Building & Assemblying, Zur Montage ready)
    let ugs = {};
    const todayNoTime = new Date();
    todayNoTime.setHours(0,0,0,0);
    const targetNoTime = new Date(targetDate);
    targetNoTime.setHours(0,0,0,0);
    const daysLeftGlobal = Math.ceil((targetNoTime - todayNoTime) / (1000 * 60 * 60 * 24));

    bauteileData.forEach(p => {
        let ub = p["Unterbaugruppe"] || 'Keine';
        if (ub === 'Keine') return;
        
        let bg = p["Baugruppe"] || 'Sonstiges';
        let key = bg + "||" + ub;
        if (!ugs[key]) {
            ugs[key] = { 
                name: ub, baugruppe: bg, parts: [], missingNames: [], status: p["Unterbaugruppen-Status"] || 'Ausstehend',
                maxW: 0, minPW: 999999, // Wartet (Ass + Mon)
                maxA: 0, minPA: 999999, // Assembly (Ass)
                maxM: 0, minPM: 999999  // Montage (Mon)
            };
        }
        ugs[key].parts.push(p);
        
        let assembly = parseInt(p["Assembly Zeit"]) || 0;
        let montage = parseInt(p["Montage Zeit"]) || 0;
        
        let reqW = assembly + montage;
        if (reqW > ugs[key].maxW) ugs[key].maxW = reqW;
        let pW = daysLeftGlobal - reqW;
        if (pW < ugs[key].minPW) ugs[key].minPW = pW;
        
        let reqA = assembly;
        if (reqA > ugs[key].maxA) ugs[key].maxA = reqA;
        let pA = daysLeftGlobal - reqA;
        if (pA < ugs[key].minPA) ugs[key].minPA = pA;

        let reqM = montage;
        if (reqM > ugs[key].maxM) ugs[key].maxM = reqM;
        let pM = daysLeftGlobal - reqM;
        if (pM < ugs[key].minPM) ugs[key].minPM = pM;

        let okStatuses = ['Im Lager', 'Assembled', 'Fertig montiert'];
        if (!okStatuses.includes(p["Status"])) {
            ugs[key].missingNames.push(p["Bauteil-Name"]);
        }
    });

    let waitingHtml = '';
    let buildingHtml = '';
    let readyHtml = '';

    // Create an array so we can sort them, but the sorting depends on which table they fall into.
    // We will separate them first, then sort each group.
    
    let listWaiting = [];
    let listBuilding = [];
    let listReady = [];

    Object.values(ugs).forEach(ug => {
        let allImLager = ug.missingNames.length === 0;
        if (!allImLager) {
            listWaiting.push(ug);
        } else {
            if (ug.status === 'Assembled' || ug.status === 'Montiert') {
                listReady.push(ug);
            } else {
                listBuilding.push(ug);
            }
        }
    });

    listWaiting.sort((a,b) => a.minPW - b.minPW).forEach(ug => {
        let missingParts = ug.parts.filter(p => !['Im Lager', 'Assembled', 'Fertig montiert'].includes(p["Status"]));
        let arrivedParts = ug.parts.filter(p => ['Im Lager', 'Assembled', 'Fertig montiert'].includes(p["Status"]));
        let pText = ug.minPW < 0 ? `<span style="color:var(--danger);font-weight:bold;">${ug.minPW} T</span>` : `<span style="color:var(--success);">${ug.minPW} T</span>`;
        let escapedName = ug.name.replace(/'/g, "\\'").replace(/"/g, "&quot;");

        let missingStr = missingParts.map(p => {
            let pName = p["Bauteil-Name"] || 'Unbenannt';
            let pStatus = p["Status"] || 'Nicht begonnen';
            return `<span style="color:var(--danger); font-size:0.75rem;"><i class="fa-solid fa-circle-xmark"></i> ${pName} (${pStatus})</span>`;
        }).join('<br>');

        let arrivedStr = arrivedParts.length > 0 ? 
            arrivedParts.map(p => `<span style="color:var(--success); font-size:0.75rem;"><i class="fa-solid fa-circle-check"></i> ${p["Bauteil-Name"] || 'Unbenannt'} (Im Lager)</span>`).join('<br>') : '';

        waitingHtml += `
            <tr>
                <td><a href="javascript:void(0)" onclick="jumpToBauteil('${escapedName}')" style="color:inherit; text-decoration:none; display:inline-block; border-bottom: 1px dashed currentcolor;"><strong>${ug.name}</strong></a><br><span style="font-size:0.75rem;color:var(--text-muted);">${ug.baugruppe}</span></td>
                <td>
                    ${missingStr}
                    ${arrivedStr ? `<div style="margin-top:3px; border-top:1px dashed rgba(255,255,255,0.08); padding-top:2px;">${arrivedStr}</div>` : ''}
                </td>
                <td><span>${daysLeftGlobal} T</span></td>
                <td><span>${ug.maxW} T</span></td>
                <td>${pText}</td>
            </tr>
        `;
    });

    listBuilding.sort((a,b) => a.minPA - b.minPA).forEach(ug => {
        let pText = ug.minPA < 0 ? `<span style="color:var(--danger);font-weight:bold;">${ug.minPA} T</span>` : `<span style="color:var(--success);">${ug.minPA} T</span>`;
        let escapedName = ug.name.replace(/'/g, "\\'").replace(/"/g, "&quot;");
        buildingHtml += `
            <tr>
                <td><a href="javascript:void(0)" onclick="jumpToBauteil('${escapedName}')" style="color:inherit; text-decoration:none; display:inline-block; border-bottom: 1px dashed currentcolor;"><strong>${ug.name}</strong></a><br><span style="font-size:0.75rem;color:var(--text-muted);">${ug.baugruppe}</span></td>
                <td><span>${daysLeftGlobal} T</span></td>
                <td><span>${ug.maxA} T</span></td>
                <td>${pText}</td>
            </tr>
        `;
    });

    listReady.sort((a,b) => a.minPM - b.minPM).forEach(ug => {
        let pText = ug.minPM < 0 ? `<span style="color:var(--danger);font-weight:bold;">${ug.minPM} T</span>` : `<span style="color:var(--success);">${ug.minPM} T</span>`;
        let escapedName = ug.name.replace(/'/g, "\\'").replace(/"/g, "&quot;");
        readyHtml += `
            <tr>
                <td><a href="javascript:void(0)" onclick="jumpToBauteil('${escapedName}')" style="color:inherit; text-decoration:none; display:inline-block; border-bottom: 1px dashed currentcolor;"><strong>${ug.name}</strong></a><br><span style="font-size:0.75rem;color:var(--text-muted);">${ug.baugruppe}</span></td>
                <td><span>${daysLeftGlobal} T</span></td>
                <td><span>${ug.maxM} T</span></td>
                <td>${pText}</td>
            </tr>
        `;
    });

    // Add individual parts without Unterbaugruppe that are Im Lager / Assembled (Zur Montage ready)
    let einzelPartsReady = [];
    bauteileData.forEach(p => {
        let ub = p["Unterbaugruppe"] || 'Keine';
        if (ub === 'Keine' || ub.trim() === '') {
            if (['Im Lager', 'Assembled'].includes(p["Status"])) {
                let montage = parseInt(p["Montage Zeit"]) || 0;
                let requiredTime = montage;
                let puffer = daysLeftGlobal - requiredTime;
                einzelPartsReady.push({ p, puffer, requiredTime });
            }
        }
    });

    einzelPartsReady.sort((a,b) => a.puffer - b.puffer).forEach(item => {
        let p = item.p;
        let pText = item.puffer < 0 ? `<span style="color:var(--danger);font-weight:bold;">${item.puffer} T</span>` : `<span style="color:var(--success);">${item.puffer} T</span>`;
        let pName = p["Bauteil-Name"] || 'Unbenannt';
        let escapedName = pName.replace(/'/g, "\\'").replace(/"/g, "&quot;");
        readyHtml += `
            <tr>
                <td><a href="javascript:void(0)" onclick="jumpToBauteil('${escapedName}')" style="color:inherit; text-decoration:none; display:inline-block; border-bottom: 1px dashed currentcolor;"><strong>${pName}</strong></a><br><span style="font-size:0.75rem;color:var(--text-muted);">${p["Baugruppe"] || 'Sonstiges'} (Einzelteil)</span></td>
                <td><span>${daysLeftGlobal} T</span></td>
                <td><span>${item.requiredTime} T</span></td>
                <td>${pText}</td>
            </tr>
        `;
    });

    // Add individual parts in Eigenfertigung (treated as Building & Assemblying -> uses only Assembly Zeit)
    let eigenParts = [];
    bauteileData.forEach(p => {
        let f = (p["Fertiger / Firma"] || '').toLowerCase();
        if (p["Status"] === 'In Fertigung' && (f.includes('eigen') || f === 'fsae' || f === 'munic')) {
            let assembly = parseInt(p["Assembly Zeit"]) || 0;
            let requiredTime = assembly;
            let puffer = daysLeftGlobal - requiredTime;
            eigenParts.push({p, puffer, requiredTime});
        }
    });
    
    eigenParts.sort((a,b) => a.puffer - b.puffer).forEach(item => {
        let p = item.p;
        let pText = item.puffer < 0 ? `<span style="color:var(--danger);font-weight:bold;">${item.puffer} T</span>` : `<span style="color:var(--success);">${item.puffer} T</span>`;
        let pName = p["Bauteil-Name"] || 'Unbenannt';
        let escapedName = pName.replace(/'/g, "\\'").replace(/"/g, "&quot;");
        buildingHtml += `
            <tr>
                <td><a href="javascript:void(0)" onclick="jumpToBauteil('${escapedName}')" style="color:inherit; text-decoration:none; display:inline-block; border-bottom: 1px dashed currentcolor;"><strong>${pName}</strong></a><br><span style="font-size:0.75rem;color:var(--text-muted);">${p["Baugruppe"]} (Eigen)</span></td>
                <td><span>${daysLeftGlobal} T</span></td>
                <td><span>${item.requiredTime} T</span></td>
                <td>${pText}</td>
            </tr>
        `;
    });

    if(!criticalDesignHtml) criticalDesignHtml = '<tr><td colspan="3" style="text-align:center; color:var(--text-muted);">Keine anstehenden Designs</td></tr>';
    if(!waitingHtml) waitingHtml = '<tr><td colspan="2" style="text-align:center; color:var(--text-muted);">Keine Unterbaugruppen warten auf Teile</td></tr>';
    if(!buildingHtml) buildingHtml = '<tr><td colspan="2" style="text-align:center; color:var(--text-muted);">Keine Unterbaugruppen bereit zum Assembliing</td></tr>';
    if(!readyHtml) readyHtml = '<tr><td colspan="2" style="text-align:center; color:var(--text-muted);">Keine fertig assemblierten Unterbaugruppen</td></tr>';

    document.getElementById('criticalDesignBody').innerHTML = criticalDesignHtml;
    let wb = document.getElementById('waitingPartsBody');
    if (wb) wb.innerHTML = waitingHtml;
    let cb = document.getElementById('criticalBuildBody');
    if (cb) cb.innerHTML = buildingHtml;
    let rm = document.getElementById('readyMontageBody');
    if (rm) rm.innerHTML = readyHtml;

    // Critical items: Overdue or design/order deadlines in next 7 days (+ overdue deliveries)
    let allCritical = [];
    partsWithDates.forEach(part => {
        let critInfo = getPartCriticalInfo(part, part.dates);
        if (critInfo) allCritical.push(critInfo);
    });

    allCritical.sort((a, b) => a.diffDays - b.diffDays);

    let critNumEl = document.getElementById('criticalNumber');
    if (critNumEl) {
        critNumEl.innerHTML = allCritical.length > 0 ? 
            `<span style="color:var(--danger)">${allCritical.length} kritisch</span>` : 
            `<span style="color:var(--success)">0 kritisch</span>`;
    }

    let critListEl = document.getElementById('criticalList');
    if (critListEl) {
        if (allCritical.length === 0) {
            critListEl.innerHTML = `<div style="color:var(--success); font-size:0.85rem; padding:8px 0; display:flex; align-items:center; gap:6px;">
                <i class="fa-solid fa-circle-check"></i> Alles im Zeitplan! Keine überfälligen Deadlines.
            </div>`;
        } else {
            let listHtml = '';
            allCritical.forEach(item => {
                let p = item.p;
                let name = p["Bauteil-Name"] || 'Unbenannt';
                let escapedName = name.replace(/'/g, "\\'").replace(/"/g, "&quot;");
                let bg = p["Baugruppe"] || '';
                let diffDays = item.diffDays;
                
                let badgeStyle = '';
                let badgeText = '';
                if (diffDays < 0) {
                    badgeStyle = 'background: rgba(239, 68, 68, 0.2); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.4);';
                    badgeText = `<i class="fa-solid fa-triangle-exclamation"></i> ${Math.abs(diffDays)} T überfällig`;
                } else if (diffDays <= 7) {
                    badgeStyle = 'background: rgba(245, 158, 11, 0.2); color: #f59e0b; border: 1px solid rgba(245, 158, 11, 0.4);';
                    badgeText = `<i class="fa-solid fa-clock"></i> in ${diffDays} T`;
                } else {
                    badgeStyle = 'background: rgba(99, 102, 241, 0.2); color: #a5b4fc; border: 1px solid rgba(99, 102, 241, 0.4);';
                    badgeText = `<i class="fa-regular fa-calendar"></i> in ${diffDays} T`;
                }
                
                listHtml += `
                    <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(255,255,255,0.03); border-radius:6px; padding:6px 10px; border-left:3px solid ${diffDays < 0 ? 'var(--danger)' : (diffDays <= 7 ? 'var(--warning)' : '#6366f1')}; gap:8px;">
                        <div style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1;">
                            <a href="javascript:void(0)" onclick="jumpToBauteil('${escapedName}')" style="color:var(--text-color); font-weight:700; font-size:0.85rem; text-decoration:none; border-bottom:1px dashed currentcolor;" title="${name} (${bg})">${name}</a>
                            ${bg ? `<span style="font-size:0.7rem; color:var(--text-muted); margin-left:6px;">${bg}</span>` : ''}
                        </div>
                        <span style="${badgeStyle} padding:2px 6px; border-radius:4px; font-weight:600; font-size:0.7rem; white-space:nowrap;">${badgeText}</span>
                    </div>
                `;
            });
            critListEl.innerHTML = listHtml;
        }
    }

    // 5. Normteile Übersicht
    let nToOrder = 0;
    let nOrdered = 0;
    let nReady = 0;

    normteileData.forEach(row => {
        let nName = row['Normteil Name'];
        let nCat = row['Kategorie'];
        if (!nName || !nCat) return;

        let totalQty = 0;
        bauteileData.forEach(b => {
            try {
                let reqs = JSON.parse(b['Benötigte Normteile'] || '[]');
                reqs.forEach(r => {
                    if (r.name === nName && r.cat === nCat) {
                        totalQty += (parseInt(r.qty) || 1);
                    }
                });
            } catch(e) {}
        });

        if (totalQty === 0) return; // Ignore if not needed anywhere
        
        let stock = parseInt(row['Bestand']) || 0;
        let ordered = parseInt(row['Bestellte Stückzahl (Zahl)']) || 0;
        let arrived = row['Angekommen (Check)'] === 'true' || row['Angekommen (Check)'] === true || row['Angekommen (Check)'] === 'Ja' || row['Angekommen (Check)'] === '1';

        if (totalQty <= stock || (totalQty <= stock + ordered && arrived)) {
            nReady++;
        } else if (totalQty <= stock + ordered && !arrived) {
            nOrdered++;
        } else {
            nToOrder++;
        }
    });

    let eToOrder = document.getElementById('ntToOrder');
    if (eToOrder) eToOrder.innerText = nToOrder;
    let eOrdered = document.getElementById('ntOrdered');
    if (eOrdered) eOrdered.innerText = nOrdered;
    let eReady = document.getElementById('ntReady');
    if (eReady) eReady.innerText = nReady;

    // 6. Zu bestellen Panel (beinhaltet "Zu bestellen" und "Bestellt" bis "In Fertigung")
    let toOrderHtml = '';
    
    let toOrderItems = bauteileData.filter(b => b["Status"] === "Zu bestellen" || b["Status"] === "Bestellt").map(b => {
        let dates = calculateDates(b);
        let dA = dates.abschickdatum;
        let dL = dates.lieferdatum;
        let status = b["Status"];
        let diffDays = Math.ceil((dA - today) / (1000 * 60 * 60 * 24));
        return { b, dA, dL, status, diffDays };
    }).sort((a, b) => {
        // "Bestellt" ganz oben anzeigen (wartet auf Bestätigung), danach "Zu bestellen" nach Dringlichkeit
        if (a.status !== b.status) {
            return a.status === "Bestellt" ? -1 : 1;
        }
        return a.diffDays - b.diffDays;
    });

    toOrderItems.forEach(item => {
        let b = item.b;
        let cat = b["Baugruppe"] || "Bauteil";
        let name = b["Bauteil-Name"] || "Unbenannt";
        let fertiger = b["Fertiger / Firma"] || "Kein Fertiger";
        let escapedName = name.replace(/'/g, "\\'").replace(/"/g, "&quot;");
        let dA = item.dA;
        let dL = item.dL;
        let status = item.status;
        let diffDays = item.diffDays;
        let color = diffDays < 0 ? 'var(--danger)' : (diffDays <= 7 ? 'var(--warning)' : 'var(--success)');

        let statusBadge = status === 'Bestellt' ? 
            `<span style="margin-left:6px; background:rgba(245, 158, 11, 0.2); color:#f59e0b; border:1px solid rgba(245,158,11,0.4); padding:1px 6px; border-radius:4px; font-size:0.7rem; font-weight:700;"><i class="fa-solid fa-clock"></i> Bestellt</span>` :
            `<span style="margin-left:6px; background:rgba(239, 68, 68, 0.2); color:#ef4444; border:1px solid rgba(239,68,68,0.4); padding:1px 6px; border-radius:4px; font-size:0.7rem; font-weight:700;"><i class="fa-solid fa-cart-arrow-down"></i> Zu bestellen</span>`;
        
        let deadlineCell = status === 'Bestellt' ?
            `<td style="white-space:nowrap;" title="Wartet auf Bestätigung / Fertigungsstart"><span style="color:var(--warning); font-size:0.75rem; font-weight:600;"><i class="fa-solid fa-hourglass-half"></i> Wartet auf Bestätigung</span></td>` :
            `<td style="color:${color}; font-weight:bold; white-space:nowrap;" title="Bestellen bis: ${dA.toLocaleDateString('de-DE')}">${dA.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})} <span style="font-size:0.75rem;">(${diffDays} T)</span></td>`;

        toOrderHtml += `
            <tr>
                <td><span style="background:var(--primary); padding:2px 6px; border-radius:4px; font-size:0.7rem; color:white;"><i class="fa-solid fa-cube"></i> ${cat}</span></td>
                <td>
                    <div style="display:flex; align-items:center; flex-wrap:wrap; gap:4px;">
                        <a href="javascript:void(0)" onclick="jumpToBauteil('${escapedName}')" style="color:inherit; text-decoration:none; display:inline-block; border-bottom: 1px dashed currentcolor;"><strong>${name}</strong></a>
                        ${statusBadge}
                    </div>
                    <span style="font-size:0.75rem; color:var(--text-muted);">${fertiger}</span>
                </td>
                ${deadlineCell}
            </tr>
        `;
    });

    // B) Normteile
    let missingNormteileCount = 0;
    normteileData.forEach((row, i) => {
        let nName = row['Normteil Name'];
        let nCat = row['Kategorie'];
        if (!nName || !nCat) return;

        let totalQty = 0;
        bauteileData.forEach(b => {
            try {
                let reqs = JSON.parse(b['Benötigte Normteile'] || '[]');
                reqs.forEach(r => {
                    if (r.name === nName && r.cat === nCat) {
                        totalQty += (parseInt(r.qty) || 1);
                    }
                });
            } catch(e) {}
        });

        if (totalQty === 0) return;
        
        let stock = parseInt(row['Bestand']) || 0;
        let ordered = parseInt(row['Bestellte Stückzahl (Zahl)']) || 0;
        let arrived = row['Angekommen (Check)'] === 'true' || row['Angekommen (Check)'] === true || row['Angekommen (Check)'] === 'Ja' || row['Angekommen (Check)'] === '1';

        if (!(totalQty <= stock || (totalQty <= stock + ordered && arrived)) && !(totalQty <= stock + ordered && !arrived)) {
            let missing = totalQty - stock - ordered;
            if (missing > 0) missingNormteileCount++;
        }
    });

    if (missingNormteileCount > 0) {
        toOrderHtml += `
            <tr>
                <td colspan="3">
                    <a href="javascript:void(0)" onclick="switchTab('normteile'); setTimeout(() => { let i = document.getElementById('normteileSearch'); if(i) { i.value='#missing'; filterNormteile(); } }, 100);" style="color:var(--info); text-decoration:none; display:inline-block; border-bottom: 1px dashed currentcolor;" title="Normteile-Reiter öffnen">
                        <strong><i class="fa-solid fa-list-check"></i> ${missingNormteileCount} verschiedene Normteile fehlen</strong>
                    </a>
                </td>
            </tr>
        `;
    }

    let toOrderBody = document.getElementById('toOrderBody');
    if (toOrderBody) {
        if (toOrderHtml === '') {
            toOrderHtml = `<tr><td colspan="4" style="text-align:center; padding:15px; color:var(--text-muted);"><i class="fa-solid fa-check-circle" style="color:var(--success);"></i> Alles erledigt! Keine offenen Bestellungen.</td></tr>`;
        }
        toOrderBody.innerHTML = toOrderHtml;
    }

    // 7. In Fertigung Panel (ganz hinten unten)
    let inFertigungHtml = '';
    let inFertigungItems = bauteileData.filter(b => ['In Fertigung', 'In Lieferung'].includes(b["Status"])).map(b => {
        let dates = calculateDates(b);
        let dL = dates.lieferdatum;
        let diffLiefer = Math.ceil((dL - today) / (1000 * 60 * 60 * 24));
        let orderDate = getOrderDate(b, dates);
        let daysAgo = Math.floor((todayNoTime - orderDate) / (1000 * 60 * 60 * 24));
        return { b, dates, dL, diffLiefer, orderDate, daysAgo };
    }).sort((a, b) => a.diffLiefer - b.diffLiefer);

    inFertigungItems.forEach(item => {
        let b = item.b;
        let name = b["Bauteil-Name"] || "Unbenannt";
        let bg = b["Baugruppe"] || "";
        let fertiger = b["Fertiger / Firma"] || "";
        let escapedName = name.replace(/'/g, "\\'").replace(/"/g, "&quot;");
        let status = b["Status"];
        let daysAgo = item.daysAgo;
        let dL = item.dL;
        let diffLiefer = item.diffLiefer;

        let statusBadge = '';
        if (status === 'In Fertigung') {
            statusBadge = `<span style="background:rgba(59, 130, 246, 0.2); color:#60a5fa; border:1px solid rgba(59,130,246,0.4); padding:2px 6px; border-radius:4px; font-size:0.7rem; font-weight:600; white-space:nowrap;"><i class="fa-solid fa-gears"></i> In Fertigung</span>`;
        } else if (status === 'In Lieferung') {
            statusBadge = `<span style="background:rgba(168, 85, 247, 0.2); color:#c084fc; border:1px solid rgba(168,85,247,0.4); padding:2px 6px; border-radius:4px; font-size:0.7rem; font-weight:600; white-space:nowrap;"><i class="fa-solid fa-truck"></i> In Lieferung</span>`;
        }

        let orderedText = '';
        if (daysAgo === 0) {
            orderedText = `<span style="color:#60a5fa; font-weight:600;"><i class="fa-solid fa-clock"></i> heute</span>`;
        } else if (daysAgo === 1) {
            orderedText = `<span style="color:#60a5fa; font-weight:600;"><i class="fa-solid fa-clock"></i> vor 1 T</span>`;
        } else if (daysAgo > 1) {
            orderedText = `<span style="color:var(--text-main); font-weight:600;"><i class="fa-solid fa-clock"></i> vor ${daysAgo} T</span>`;
        } else {
            orderedText = `<span style="color:var(--text-muted); font-size:0.75rem;">geplant (${Math.abs(daysAgo)} T)</span>`;
        }

        let lieferColor = diffLiefer < 0 ? 'var(--danger)' : (diffLiefer <= 7 ? 'var(--warning)' : 'var(--text-main)');
        let lieferText = diffLiefer < 0 ? 
            `<span style="color:${lieferColor}; font-weight:bold;">${Math.abs(diffLiefer)} T Verzug</span>` : 
            `<span style="color:${lieferColor};">in ${diffLiefer} T</span>`;

        inFertigungHtml += `
            <tr>
                <td>
                    <a href="javascript:void(0)" onclick="jumpToBauteil('${escapedName}')" style="color:inherit; text-decoration:none; display:inline-block; border-bottom: 1px dashed currentcolor;"><strong>${name}</strong></a>
                    <br><span style="font-size:0.75rem; color:var(--text-muted);">${bg}${fertiger ? ' • ' + fertiger : ''}</span>
                </td>
                <td>${statusBadge}</td>
                <td style="white-space:nowrap;" title="Bestellt am / geplant: ${item.orderDate ? item.orderDate.toLocaleDateString('de-DE') : '-'}">${orderedText}</td>
                <td style="white-space:nowrap;" title="Lieferdatum: ${dL.toLocaleDateString('de-DE')}">${dL.toLocaleDateString('de-DE', {day:'2-digit', month:'2-digit'})} (${lieferText})</td>
            </tr>
        `;
    });

    let inFertigungBody = document.getElementById('inFertigungBody') || document.getElementById('inOrderBody');
    if (inFertigungBody) {
        if (inFertigungHtml === '') {
            inFertigungHtml = `<tr><td colspan="4" style="text-align:center; padding:15px; color:var(--text-muted);"><i class="fa-solid fa-gears" style="color:var(--primary);"></i> Keine Bauteile aktuell in Fertigung / Lieferung.</td></tr>`;
        }
        inFertigungBody.innerHTML = inFertigungHtml;
    }

    if (typeof updateGanttFilters === 'function') updateGanttFilters();
    if (typeof renderGanttSummary === 'function') renderGanttSummary();
    if (document.getElementById('gantt') && document.getElementById('gantt').classList.contains('active') && typeof renderGanttChart === 'function') {
        renderGanttChart();
    }
}

// Updaters
function updateB(index, key, value) {
    pushHistory();
    bauteileData[index][key] = value;
    markDirty();
    if (key === 'Fertiger / Firma') {
        
renderLieferanten(); 
    }
    updateDashboard(); // Update home real-time
}

function updateL(index, key, value) {
    pushHistory();
    if (!lieferantenData[index]) return;
    if (key === 'Notizen') {
        let currentStatus = lieferantenData[index]['Status Saison'] || (lieferantenData[index]['Bestätigt für Saison (Check)'] === 'true' ? 'Bestätigt' : '');
        let cleanVal = value.replace(/<!--saison:(.*?)-->/g, '').replace(/\[Saison: (.*?)\]/g, '').trim();
        lieferantenData[index][key] = currentStatus ? (cleanVal ? cleanVal + ` <!--saison:${currentStatus}-->` : `<!--saison:${currentStatus}-->`) : cleanVal;
    } else {
        lieferantenData[index][key] = value;
    }
    markDirty();
}

// Dynamic Columns
function addBauteilColumn() { openAddColumnModal('bauteile'); }

function delBauteilColumn(colName) {
    if (confirm(`Möchtest du die Spalte '${colName}' wirklich komplett löschen?`)) {
        pushHistory();
        bauteileColumns = bauteileColumns.filter(c => c !== colName);
        markDirty();
        bauteileData.forEach(row => { delete row[colName]; });
        renderBauteile();
    }
}

function moveCol(type, colName, dir) {
    let cols = type === 'bauteile' ? bauteileColumns : (type === 'lieferanten' ? lieferantenColumns : normteileColumns);
    let idx = cols.indexOf(colName);
    if (idx <= 0) return; // Cannot move the first column
    
    let newIdx = idx + dir;
    if (newIdx <= 0) return; // Cannot move into the first column's spot
    
    if (newIdx > 0 && newIdx < cols.length) {
        let temp = cols[idx];
        cols[idx] = cols[newIdx];
        cols[newIdx] = temp;
        
        localStorage.setItem('colOrder_' + type, JSON.stringify(cols));
        
        if (type === 'bauteile') renderBauteile();
        else if (type === 'lieferanten') renderLieferanten();
        else renderNormteile();
    }
}

function addLieferantColumn() { openAddColumnModal('lieferanten'); }

function delLieferantColumn(colName) {
    if (confirm(`Möchtest du die Spalte '${colName}' wirklich komplett löschen?`)) {
        pushHistory();
        lieferantenColumns = lieferantenColumns.filter(c => c !== colName);
        markDirty();
        lieferantenData.forEach(row => { delete row[colName]; });
        
renderLieferanten();
    }
}

// Add Rows
function addBauteilRow() { openAddBauteilModal(); }

function addLieferantRow() { openAddLieferantModal(); }

window.openAddLieferantModal = function() {
    if (sessionStorage.getItem('suspension_readonly') === 'true') return;
    document.getElementById('addLieferantModal').style.display = '';
    document.getElementById('addLieferantModal').classList.add('show');
    document.getElementById('newLieferantVerfahrenInput').value = '';
    document.getElementById('newLieferantNameInput').value = '';
    document.getElementById('newLieferantEmailInput').value = '';
    document.getElementById('newLieferantWebInput').value = '';
    if (document.getElementById('newLieferantStatusInput')) document.getElementById('newLieferantStatusInput').value = 'Offen';
    if (document.getElementById('newLieferantTypInput')) document.getElementById('newLieferantTypInput').value = 'Sponsoren';
    updateVerfahrenSuggestions();
};

window.closeAddLieferantModal = function() {
    try {
        document.getElementById('addLieferantModal').classList.remove('show');
    } catch(e) {}
};

window.saveAddLieferantModal = function() {
    try {
        let verfahren = document.getElementById('newLieferantVerfahrenInput').value.trim() || 'Sonstiges';
        let name = document.getElementById('newLieferantNameInput').value.trim();
        let email = document.getElementById('newLieferantEmailInput').value.trim();
        let web = document.getElementById('newLieferantWebInput').value.trim();
        let typ = document.getElementById('newLieferantTypInput') ? document.getElementById('newLieferantTypInput').value : '';
        let statusSaison = normalizeSaisonStatus(document.getElementById('newLieferantStatusInput') ? document.getElementById('newLieferantStatusInput').value : 'Offen');
        
        if (!name) { alert("Bitte einen Firmennamen eingeben!"); return; }
        
        pushHistory();
        let newRow = {};
        lieferantenColumns.forEach(c => newRow[c] = "");
        newRow["Fertigungsverfahren"] = verfahren;
        newRow["Firma (Fertiger)"] = name;
        newRow["Typ"] = typ;
        newRow["Email"] = email;
        newRow["Webseite"] = web;
        newRow["Status Saison"] = statusSaison;
        newRow["Bestätigt für Saison (Check)"] = statusSaison === 'Bestätigt' ? 'true' : 'false';
        
        if (statusSaison) {
            localStorage.setItem('spon_status_' + name, statusSaison);
            localStorage.setItem('spon_conf_' + name, statusSaison === 'Bestätigt' ? 'true' : 'false');
        }
        
        lieferantenData.push(newRow);
        markDirty();
        renderLieferanten();
        renderBauteile(); 
        closeAddLieferantModal();
    } catch(e) {
        alert("Error: " + e.message);
    }
};

window.updateVerfahrenSuggestions = function() {
    const list = document.getElementById('verfahrenList');
    if (!list) return;
    const unique = [...new Set(lieferantenData.map(l => l["Fertigungsverfahren"] || 'Sonstiges'))].sort();
    list.innerHTML = unique.map(v => `<option value="${v}">`).join('');
};

// Delete Rows
function delB(index) {
    if(confirm("Bauteil wirklich löschen?")) {
        pushHistory();
        if (bauteileData[index] && bauteileData[index].id) {
            explicitDeletedIds.bauteile.add(bauteileData[index].id);
        }
        bauteileData.splice(index, 1);
        markDirty();
        renderBauteile();
        
renderLieferanten();
        updateDashboard();
    }
}

function delL(index) {
    if(confirm("Lieferant wirklich löschen?")) {
        pushHistory();
        if (lieferantenData[index] && lieferantenData[index].id) {
            explicitDeletedIds.lieferanten.add(lieferantenData[index].id);
        }
        lieferantenData.splice(index, 1);
        markDirty();
        
renderLieferanten();
        renderBauteile();
    }
}

// Dirty State Management
let hasUnsavedChanges = false;



function markDirty() {
    hasUnsavedChanges = true;
    let saveBtn = document.getElementById('saveBtn');
    if (saveBtn && !saveBtn.innerHTML.includes('fa-spin')) {
        saveBtn.style.backgroundColor = 'var(--danger)'; // Highlight save button in red
    }
}

// Init
window.onload = loadData;


// --- NORMTEILE LOGIC ---
let currentBauteilIndex = null;
let currentModalData = [];

function openModal(index) {
    currentBauteilIndex = index;
    let jsonStr = bauteileData[index]['Benötigte Normteile'] || '[]';
    try { currentModalData = JSON.parse(jsonStr); } catch(e) { currentModalData = []; }
    if (!Array.isArray(currentModalData)) currentModalData = [];
    
    document.getElementById('modalTitle').innerText = 'Normteile verwalten: ' + (bauteileData[index]['Bauteil-Name'] || 'Unbenannt');
    renderModal();
    document.getElementById('normteileModal').classList.add('show');
}

function closeModal() {
    document.getElementById('normteileModal').classList.remove('show');
}

function saveModal() {
    pushHistory();
    bauteileData[currentBauteilIndex]['Benötigte Normteile'] = JSON.stringify(currentModalData);
    markDirty();
    closeModal();
    renderBauteile();
    renderNormteile();
    updateDashboard();
}


function renderModal() {
    const uniqueCats = [...new Set(normteileData.map(n => n['Kategorie']).filter(n=>n))].sort();
    let catListHtml = uniqueCats.map(c => `<option value="${c}">`).join('');

    const tbody = document.getElementById('modalNormteileBody');
    tbody.innerHTML = '';
    currentModalData.forEach((item, i) => {
        let currentCat = item.cat || '';
        let filteredNames = [...new Set(normteileData.filter(n => n['Kategorie'] === currentCat).map(n => n['Normteil Name']).filter(n=>n))].sort();
        let nameListHtml = filteredNames.map(n => `<option value="${n}">`).join('');
        
        tbody.innerHTML += `<tr>
            <td>
                <input type="text" list="catList_${i}" value="${currentCat}" placeholder="Gruppe..." onchange="updateModalItem(${i}, 'cat', this.value)">
                <datalist id="catList_${i}">${catListHtml}</datalist>
            </td>
            <td>
                <input type="text" list="nameList_${i}" value="${item.name || ''}" placeholder="Art..." onchange="updateModalItem(${i}, 'name', this.value)">
                <datalist id="nameList_${i}">${nameListHtml}</datalist>
            </td>
            <td><input type="number" min="1" value="${item.qty || 1}" onchange="updateModalItem(${i}, 'qty', this.value)" style="min-width:60px"></td>
            <td><button class="delete-btn" onclick="delModalRow(${i})"><i class="fa-solid fa-trash"></i></button></td>
        </tr>`;
    });
}

function addModalRow() {
    currentModalData.push({cat: '', name: '', qty: 1});
    renderModal();
}

function updateModalItem(i, key, val) {
    currentModalData[i][key] = val;
    let cat = currentModalData[i].cat;
    let name = currentModalData[i].name;
    
    if (cat && name) {
        if (!normteileData.some(n => n['Kategorie'] === cat && n['Normteil Name'] === name)) {
            let nr = {};
            normteileColumns.forEach(c => nr[c] = '');
            nr['Kategorie'] = cat;
            nr['Normteil Name'] = name;
            normteileData.push(nr);
            renderNormteile();
        }
    }
    if (key === 'cat') renderModal();
}
function delModalRow(i) {
    currentModalData.splice(i, 1);
    renderModal();
}

function isStandardNCol(col) {
    return ['Normteil Name', 'Kategorie', 'Beschreibung / Norm', 'Shop Link'].includes(col);
}


function renderNormteile() {
    const thead = document.getElementById('normteileHead');
    const tbody = document.getElementById('normteileBody');
    
    let headHtml = '<tr>';
    normteileColumns.forEach(col => {
        let sClass = col === 'Normteil Name' ? ' class="sticky-col-main"' : '';
        if (col === 'Bestellte Stückzahl (Zahl)') {
            headHtml += `<th>Benötigt für (Gesamtanzahl)</th>`;
        }
        let isFirst = col === 'Normteil Name';
        headHtml += `<th${sClass}>
            <div style="display:flex; justify-content:space-between; align-items:center;">
                ${!isFirst ? `<button style="background:none;border:none;color:inherit;cursor:pointer;opacity:0.4;padding:0 4px;" onclick="moveCol('normteile', '${col}', -1)"><i class="fa-solid fa-caret-left"></i></button>` : '<span></span>'}
                <span style="flex-grow:1; text-align:center;">${displayCol(col)}</span>
                <div style="white-space:nowrap;">
                    ${!isFirst ? `<button style="background:none;border:none;color:inherit;cursor:pointer;opacity:0.4;padding:0 4px;" onclick="moveCol('normteile', '${col}', 1)"><i class="fa-solid fa-caret-right"></i></button>` : ''}
                    ${!isStandardNCol(col) ? `<button class="delete-btn" style="padding:2px; font-size:10px; margin-left:4px;" onclick="delNormteilColumn('${col}')"><i class="fa-solid fa-xmark"></i></button>` : ''}
                </div>
            </div>
        </th>`;
    });
    if (!normteileColumns.includes('Bestellte Stückzahl (Zahl)')) {
            headHtml += `<th>Benötigt für (Gesamtanzahl)</th>`;
    }
    headHtml += `<th></th></tr>`;
    thead.innerHTML = headHtml;

    tbody.innerHTML = '';
    
    let sortedData = [...normteileData].map((row, index) => ({row, index})).sort((a,b) => {
        let gA = a.row["Kategorie"] || 'Sonstiges';
        let gB = b.row["Kategorie"] || 'Sonstiges';
        if (gA === 'Sonstiges' && gB !== 'Sonstiges') return 1;
        if (gB === 'Sonstiges' && gA !== 'Sonstiges') return -1;
        let cmp = gA.localeCompare(gB);
        if (cmp === 0) {
            let nA = a.row["Normteil Name"] || '';
            let nB = b.row["Normteil Name"] || '';
            return nA.localeCompare(nB);
        }
        return cmp;
    });
    
    let currentCat = null;
    sortedData.forEach(({row, index}) => {
        let cat = row["Kategorie"] || 'Sonstiges';
        if (cat !== currentCat) {
            currentCat = cat;
            const headerTr = document.createElement('tr');
            headerTr.className = 'group-header';
            headerTr.innerHTML = `<td colspan="100%"><div class="sticky-group-header"><i class="fa-solid fa-boxes-stacked"></i> ${currentCat}</div></td>`;
            tbody.appendChild(headerTr);
        }
    
        const tr = document.createElement('tr');
        let html = '';
        
        let nName = row['Normteil Name'];
        let nCat = row['Kategorie'];
        let usageStr = "";
        let normStatus = 'none';
        
        if (nName && nCat) {
            let totalQty = 0;
            let bauteileList = [];
            let hiddenSearchArr = [];
            bauteileData.forEach(b => {
                try {
                    let reqs = JSON.parse(b['Benötigte Normteile'] || '[]');
                    reqs.forEach(r => {
                        if (r.name === nName && r.cat === nCat) {
                            let q = parseInt(r.qty) || 1;
                            totalQty += q;
                            bauteileList.push(`${b['Bauteil-Name'] || 'Unbenannt'} (${q}x)`);
                            hiddenSearchArr.push(b['Baugruppe'] || '');
                            hiddenSearchArr.push(b['Unterbaugruppe'] || '');
                        }
                    });
                } catch(e) {}
            });
            if (totalQty > 0) {
                let hiddenText = hiddenSearchArr.join(' ');
                usageStr = `<strong>Gesamt: ${totalQty}x</strong><span style="display:none;">${hiddenText}</span><br><span style="font-size:0.8rem;color:var(--text-muted)">${bauteileList.join('<br>')}</span>`;
                
                let stock = parseInt(row['Bestand']) || 0;
                let ordered = parseInt(row['Bestellte Stückzahl (Zahl)']) || 0;
                let arrived = row['Angekommen (Check)'] === 'true' || row['Angekommen (Check)'] === true || row['Angekommen (Check)'] === 'Ja' || row['Angekommen (Check)'] === '1';
                if (totalQty <= stock || (totalQty <= stock + ordered && arrived)) {
                    normStatus = 'ready';
                } else if (totalQty <= stock + ordered && !arrived) {
                    normStatus = 'ordered';
                } else {
                    normStatus = 'to_order';
                    let missing = totalQty - stock - ordered;
                    if (missing > 0) tr.setAttribute('data-missing', 'true');
                }
            }
        }
        tr.setAttribute('data-status', normStatus);
        tr.setAttribute('data-normteil-name', nName || '');
        
        normteileColumns.forEach(col => {
            let sClass = col === 'Normteil Name' ? ' class="sticky-col-main"' : '';
        if (col === 'Bestellte Stückzahl (Zahl)') {
                html += `<td>${usageStr}</td>`;
            }
        
            let val = row[col] || '';
            let type = 'text';
            let isTextarea = false;
            let lowerCol = col.toLowerCase();
            
            if (lowerCol.includes('(datum)') || lowerCol.includes('date') || lowerCol.includes('deadline')) type = 'date';
            else if (lowerCol.includes('(zahl)') || lowerCol === 'bestand') type = 'number';
            
            if (lowerCol.includes('(langtext)') || lowerCol.includes('notiz') || lowerCol.includes('beschreibung') || lowerCol.includes('text') || lowerCol.includes('info') || lowerCol.includes('link')) {
                isTextarea = true;
            }
            
            if (lowerCol.includes('(check)')) {
                let isChecked = val === 'true' || val === true || val === 'Ja' || val === '1';
                html += `<td${sClass} style="text-align:center;"><input type="checkbox" ${isChecked ? 'checked' : ''} onchange="updateN(${index}, '${col}', this.checked ? 'true' : 'false');" style="width:20px; height:20px; cursor:pointer;"></td>`;
            } else if (isTextarea) {
                html += `<td${sClass}><textarea rows="1" onchange="updateN(${index}, '${col}', this.value)" ondblclick="openTextModal('normteile', ${index}, '${col}')">${val}</textarea></td>`;
            } else {
                html += `<td${sClass}><input type="${type}" value="${val}" onchange="updateN(${index}, '${col}', this.value)" ondblclick="if(this.type==='text') openTextModal('normteile', ${index}, '${col}')"></td>`;
            }
        });
        
    if (!normteileColumns.includes('Bestellte Stückzahl (Zahl)')) {
            html += `<td>${usageStr}</td>`;
        }
        
        html += `<td><button class="delete-btn" onclick="delN(${index})"><i class="fa-solid fa-trash"></i></button></td>`;
        tr.innerHTML = html;
        tbody.appendChild(tr);
    });
}
function openAddColumnModal(tableType) {
    if (sessionStorage.getItem('suspension_readonly') === 'true') return;
    document.getElementById('newColTableType').value = tableType;
    document.getElementById('newColNameInput').value = '';
    document.getElementById('newColTypeSelect').value = '';
    document.getElementById('addColumnModal').classList.add('show');
}

function closeAddColumnModal() {
    document.getElementById('addColumnModal').classList.remove('show');
}

function saveAddColumnModal() {
    let tableType = document.getElementById('newColTableType').value;
    let colName = document.getElementById('newColNameInput').value.trim();
    let colType = document.getElementById('newColTypeSelect').value;
    
    if (!colName) {
        alert("Bitte einen Spaltennamen eingeben!");
        return;
    }
    
    let finalColName = colName + (colType ? " " + colType : "");
    
    if (tableType === 'bauteile') {
        if (bauteileColumns.includes(finalColName)) { alert("Spalte existiert bereits!"); return; }
        pushHistory();
        bauteileColumns.push(finalColName);
        markDirty();
        bauteileData.forEach(row => { row[finalColName] = ""; });
        renderBauteile();
    } else if (tableType === 'lieferanten') {
        if (lieferantenColumns.includes(finalColName)) { alert("Spalte existiert bereits!"); return; }
        pushHistory();
        lieferantenColumns.push(finalColName);
        markDirty();
        lieferantenData.forEach(row => { row[finalColName] = ""; });
        renderLieferanten();
    } else if (tableType === 'normteile') {
        if (normteileColumns.includes(finalColName)) { alert("Spalte existiert bereits!"); return; }
        pushHistory();
        normteileColumns.push(finalColName);
        markDirty();
        normteileData.forEach(row => { row[finalColName] = ""; });
        renderNormteile();
    }
    closeAddColumnModal();
}


// --- ADD BAUTEIL MODAL ---
function openAddBauteilModal() {
    if (sessionStorage.getItem('suspension_readonly') === 'true') return;
    document.getElementById('newBauteilGroupInput').value = '';
    document.getElementById('newBauteilNameInput').value = '';
    document.getElementById('addBauteilModal').classList.add('show');
}


window.updateSubGroupSuggestionsForTable = function(index) {
    const uDatalist = document.getElementById('unterbaugruppenList');
    if (!uDatalist) return;
    
    let row = bauteileData[index];
    if (!row) return;
    let selectedBg = row["Baugruppe"] || 'Sonstiges';
    
    uDatalist.innerHTML = '';
    
    const uSet = new Set();
    bauteileData.forEach(r => {
        let g = r["Baugruppe"] || 'Sonstiges';
        let ug = r["Unterbaugruppe"] || 'Keine';
        if (g === selectedBg && ug !== 'Keine') {
            uSet.add(ug);
        }
    });
    
    uSet.forEach(ug => {
        let opt = document.createElement('option');
        opt.value = ug;
        uDatalist.appendChild(opt);
    });
};

window.updateSubGroupSuggestions = function() {
    const bgInput = document.getElementById('newBauteilGroupInput');
    const uDatalist = document.getElementById('unterbaugruppenList');
    if (!bgInput || !uDatalist) return;
    
    let selectedBg = bgInput.value.trim();
    uDatalist.innerHTML = '';
    
    const uSet = new Set();
    bauteileData.forEach(row => {
        let g = row["Baugruppe"] || 'Sonstiges';
        let ug = row["Unterbaugruppe"] || 'Keine';
        if (g === selectedBg && ug !== 'Keine') {
            uSet.add(ug);
        }
    });
    
    uSet.forEach(ug => {
        let opt = document.createElement('option');
        opt.value = ug;
        uDatalist.appendChild(opt);
    });
};

window.openAddBauteilModal = function() {
    document.getElementById('addBauteilModal').style.display = '';
    document.getElementById('addBauteilModal').classList.add('show');
    document.getElementById('newBauteilNameInput').value = '';
    document.getElementById('newBauteilGroupInput').value = '';
    document.getElementById('newBauteilSubGroupInput').value = '';
    let matEl = document.getElementById('newBauteilMaterialInput');
    if (matEl) matEl.value = '';
    // Reset suggestions
    updateSubGroupSuggestions();
    updateMaterialSuggestions();
};

function closeAddBauteilModal() {
    try {
        document.getElementById('addBauteilModal').style.display = '';
        document.getElementById('addBauteilModal').classList.remove('show');
    } catch (e) {
        console.error('Fehler beim Schließen des Bauteil‑Modals:', e);
    }
}

function saveAddBauteilModal() {
    try {
        let bg = document.getElementById('newBauteilGroupInput').value.trim() || 'Sonstiges';
        let name = document.getElementById('newBauteilNameInput').value.trim();
        
        let ubInput = document.getElementById('newBauteilSubGroupInput');
        let ub = (ubInput ? ubInput.value.trim() : '') || 'Keine';
        let matInput = document.getElementById('newBauteilMaterialInput');
        let mat = matInput ? matInput.value.trim() : '';
        
        if (!name) { alert("Bitte einen Bauteil-Namen eingeben!"); return; }

        pushHistory();
        let newRow = {};
        bauteileColumns.forEach(c => newRow[c] = "");
        newRow["Baugruppe"] = bg;
        newRow["Unterbaugruppe"] = ub;
        newRow["Bauteil-Name"] = name;
        newRow["Material"] = mat;
        newRow["Dringlichkeit"] = "Mittel";
        newRow["Status"] = "Nicht begonnen";
        
        // Inherit times from existing subgroup if any
        let existing = bauteileData.find(r => (r["Baugruppe"]||'Sonstiges') === bg && (r["Unterbaugruppe"]||'Keine') === ub);
        newRow["Assembly Zeit"] = existing ? (existing["Assembly Zeit"] || "2") : "2";
        newRow["Montage Zeit"] = existing ? (existing["Montage Zeit"] || "0") : "0";
        newRow["Unterbaugruppen-Status"] = existing ? (existing["Unterbaugruppen-Status"] || "Ausstehend") : "Ausstehend";
        
        let fertCol = bauteileColumns.find(c => c.toLowerCase().includes('fertigung')) || 'Fertigungsdauer / Lieferzeit';
        let kontCol = bauteileColumns.find(c => c.toLowerCase().includes('kontroll')) || 'Kontrollzeit & Puffer';
        newRow[fertCol] = "14";
        newRow[kontCol] = "7";
        
        bauteileData.push(newRow);
        markDirty();
        renderBauteile();
        updateDashboard();
        closeAddBauteilModal();
    } catch(e) {
        alert("Fehler beim Hinzufügen:\n" + e.message + "\n" + e.stack);
    }
}


// --- UNDO LOGIC ---
let historyStack = [];

function pushHistory() {
    historyStack.push({
        b: JSON.parse(JSON.stringify(bauteileData)),
        l: JSON.parse(JSON.stringify(lieferantenData)),
        n: JSON.parse(JSON.stringify(normteileData)),
        bc: [...bauteileColumns],
        lc: [...lieferantenColumns],
        nc: [...normteileColumns],
        delB: [...explicitDeletedIds.bauteile],
        delL: [...explicitDeletedIds.lieferanten],
        delN: [...explicitDeletedIds.normteile]
    });
    if (historyStack.length > 30) historyStack.shift();
    updateUndoButton();
}

function updateUndoButton() {
    const btn = document.getElementById('undoBtn');
    if (!btn) return;
    if (historyStack.length > 0) {
        btn.style.opacity = '1';
        btn.style.pointerEvents = 'auto';
        btn.style.color = 'var(--text-main)';
        btn.innerText = `Rückgängig (${historyStack.length})`;
    } else {
        btn.style.opacity = '0.5';
        btn.style.pointerEvents = 'none';
        btn.style.color = 'var(--text-muted)';
        btn.innerHTML = `<i class="fa-solid fa-rotate-left"></i> Rückgängig`;
    }
}

function undo() {
    if (historyStack.length === 0) return;
    let lastState = historyStack.pop();
    bauteileData = lastState.b;
    lieferantenData = lastState.l;
    normteileData = lastState.n;
    bauteileColumns = lastState.bc;
    lieferantenColumns = lastState.lc;
    normteileColumns = lastState.nc;
    explicitDeletedIds = {
        bauteile: new Set(lastState.delB || []),
        lieferanten: new Set(lastState.delL || []),
        normteile: new Set(lastState.delN || [])
    };
    
    renderBauteile();
    renderLieferanten();
    renderNormteile();
    updateDashboard();
    updateUndoButton();
    markDirty(); // Reverting counts as an unsaved change relative to the server
    if (historyStack.length === 0) {
        // Technically it might be clean, but we leave it dirty unless we track server state exactly.
    }
}

// Search functionality
window.jumpToBauteil = function(name) {
    switchTab('planung');
    currentBauteilQuickFilter = 'all';
    currentBauteilOwnerFilter = '';
    const pillsContainer = document.getElementById('bauteileFilterPills');
    if (pillsContainer) pillsContainer.querySelectorAll('.pill-btn').forEach(b => b.classList.remove('active'));
    const allBtn = document.getElementById('filterPartAll');
    if (allBtn) allBtn.classList.add('active');
    const ownerSel = document.getElementById('bauteileOwnerFilter');
    if (ownerSel) ownerSel.value = '';
    let searchInput = document.getElementById('bauteileSearch');
    if (searchInput) {
        searchInput.value = name;
        filterBauteile();
    }
};

window.filterByStatus = function(status) {
    switchTab('planung');
    currentBauteilQuickFilter = 'all';
    currentBauteilOwnerFilter = '';
    const pillsContainer = document.getElementById('bauteileFilterPills');
    if (pillsContainer) pillsContainer.querySelectorAll('.pill-btn').forEach(b => b.classList.remove('active'));
    const allBtn = document.getElementById('filterPartAll');
    if (allBtn) allBtn.classList.add('active');
    const ownerSel = document.getElementById('bauteileOwnerFilter');
    if (ownerSel) ownerSel.value = '';
    let searchInput = document.getElementById('bauteileSearch');
    if (searchInput) {
        searchInput.value = `#status:${status}`;
        filterBauteile();
    }
};

window.openStatusModal = function(status) {
    let modal = document.getElementById('statusModal');
    let titleEl = document.getElementById('statusModalTitle');
    let subtitleEl = document.getElementById('statusModalSubtitle');
    let bodyEl = document.getElementById('statusModalBody');
    let filterBtn = document.getElementById('statusModalFilterBtn');
    if (!modal || !bodyEl) return;

    let matching = bauteileData.filter(b => (b["Status"] || 'Nicht begonnen') === status);
    
    if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-list-check" style="color: var(--primary);"></i> Status: <strong>${status}</strong>`;
    if (subtitleEl) subtitleEl.innerHTML = `${matching.length} Bauteil${matching.length === 1 ? '' : 'e'} mit Status "${status}"`;
    
    if (filterBtn) {
        filterBtn.onclick = function() {
            closeStatusModal();
            filterByStatus(status);
        };
        filterBtn.style.display = matching.length > 0 ? 'inline-flex' : 'none';
        filterBtn.innerHTML = `<i class="fa-solid fa-table-list"></i> In Tabelle filtern (${matching.length})`;
    }

    if (matching.length === 0) {
        bodyEl.innerHTML = `
            <div style="text-align: center; padding: 40px 20px; color: var(--text-muted);">
                <i class="fa-solid fa-folder-open" style="font-size: 2.5rem; opacity: 0.3; margin-bottom: 12px; display: block;"></i>
                Keine Bauteile mit dem Status "<strong>${status}</strong>" vorhanden.
            </div>
        `;
        modal.classList.add('show');
        return;
    }

    // Group matching components by Baugruppe
    let grouped = {};
    matching.forEach(b => {
        let bg = b["Baugruppe"] || 'Sonstiges';
        if (!grouped[bg]) grouped[bg] = [];
        grouped[bg].push(b);
    });

    let html = '';
    const sortedGroups = Object.keys(grouped).sort();

    sortedGroups.forEach(bg => {
        let parts = grouped[bg].sort((a, b) => (a["Bauteil-Name"] || '').localeCompare(b["Bauteil-Name"] || ''));
        html += `
            <div style="margin-bottom: 16px; background: rgba(255,255,255,0.02); border: 1px solid var(--border); border-radius: 8px; overflow: hidden;">
                <div style="background: rgba(255,255,255,0.05); padding: 8px 14px; font-weight: 700; font-size: 0.9rem; display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--border);">
                    <span style="color: var(--primary);"><i class="fa-solid fa-folder-tree" style="margin-right: 6px;"></i> ${bg}</span>
                    <span style="font-size: 0.75rem; background: rgba(99, 102, 241, 0.2); color: #a5b4fc; padding: 2px 8px; border-radius: 10px;">${parts.length} Bauteil${parts.length === 1 ? '' : 'e'}</span>
                </div>
                <div style="padding: 6px 12px;">
        `;

        parts.forEach((p, idx) => {
            let name = p["Bauteil-Name"] || 'Unbenannt';
            let escapedName = name.replace(/'/g, "\\'").replace(/"/g, "&quot;");
            let ub = p["Unterbaugruppe"] || 'Keine';
            let fertiger = p["Fertiger / Firma"] || '';
            let verantwort = p["Verantwortlich"] || '';
            let dates = p.dates || calculateDates(p);
            
            // Format deadline depending on status
            let deadlineText = '';
            let todayNoTime = new Date();
            todayNoTime.setHours(0,0,0,0);
            
            if (['Nicht begonnen', 'Designing', 'Fertigungszeichnung', 'Kontrolle'].includes(status)) {
                let dK = new Date(dates.kontrolle);
                dK.setHours(0,0,0,0);
                let diff = Math.ceil((dK - todayNoTime) / (1000 * 60 * 60 * 24));
                deadlineText = `<span style="color: ${diff < 0 ? 'var(--danger)' : (diff <= 7 ? 'var(--warning)' : 'var(--text-muted)')}; font-size: 0.75rem;">CAD: ${dates.kontrolle.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})} (${diff < 0 ? `${diff} T überfällig` : `in ${diff} T`})</span>`;
            } else if (status === 'Zu bestellen') {
                let dA = new Date(dates.abschickdatum);
                dA.setHours(0,0,0,0);
                let diff = Math.ceil((dA - todayNoTime) / (1000 * 60 * 60 * 24));
                deadlineText = `<span style="color: ${diff < 0 ? 'var(--danger)' : (diff <= 7 ? 'var(--warning)' : 'var(--text-muted)')}; font-size: 0.75rem;">Bestellen bis: ${dates.abschickdatum.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})} (${diff < 0 ? `${diff} T überfällig` : `in ${diff} T`})</span>`;
            } else if (['Bestellt', 'In Fertigung', 'In Lieferung'].includes(status)) {
                let dL = new Date(dates.lieferdatum);
                dL.setHours(0,0,0,0);
                let diff = Math.ceil((dL - todayNoTime) / (1000 * 60 * 60 * 24));
                deadlineText = `<span style="color: ${diff < 0 ? 'var(--danger)' : 'var(--text-muted)'}; font-size: 0.75rem;">Lieferung: ${dates.lieferdatum.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})} (${diff < 0 ? `${diff} T Verzug` : `in ${diff} T`})</span>`;
            }

            let borderBottom = idx < parts.length - 1 ? 'border-bottom: 1px solid rgba(255,255,255,0.05);' : '';

            html += `
                <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 4px; ${borderBottom} gap: 10px;">
                    <div style="flex: 1; min-width: 0;">
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <a href="javascript:void(0)" onclick="jumpToBauteil('${escapedName}'); closeStatusModal();" style="font-weight: 700; color: var(--text-color); font-size: 0.85rem; text-decoration: none; border-bottom: 1px dashed currentcolor;" title="Zum Bauteil in die Planung springen">${name}</a>
                            ${ub !== 'Keine' ? `<span style="font-size: 0.7rem; color: #94a3b8; background: rgba(255,255,255,0.05); padding: 1px 6px; border-radius: 4px;"><i class="fa-solid fa-turn-up" style="transform: rotate(90deg); margin-right: 3px;"></i>${ub}</span>` : ''}
                        </div>
                        <div style="display: flex; gap: 12px; margin-top: 3px; font-size: 0.75rem; color: var(--text-muted);">
                            ${verantwort ? `<span><i class="fa-solid fa-user" style="font-size: 0.65rem;"></i> ${verantwort}</span>` : ''}
                            ${fertiger ? `<span><i class="fa-solid fa-industry" style="font-size: 0.65rem;"></i> ${fertiger}</span>` : ''}
                        </div>
                    </div>
                    <div style="display: flex; align-items: center; gap: 10px; white-space: nowrap;">
                        ${deadlineText}
                        <button class="add-btn" style="padding: 4px 8px; font-size: 0.75rem; border-radius: 6px;" onclick="jumpToBauteil('${escapedName}'); closeStatusModal();" title="Zur Planung springen">
                            <i class="fa-solid fa-arrow-right"></i>
                        </button>
                    </div>
                </div>
            `;
        });

        html += `
                </div>
            </div>
        `;
    });

    bodyEl.innerHTML = html;
    modal.classList.add('show');
};

window.closeStatusModal = function() {
    let modal = document.getElementById('statusModal');
    if (modal) modal.classList.remove('show');
};

window.jumpToNormteil = function(name) {
    switchTab('normteile');
    let searchInput = document.getElementById('normteileSearch');
    if (searchInput) {
        searchInput.value = name;
        filterNormteile();
    }
    setTimeout(() => {
        let tbody = document.getElementById("normteileBody");
        if (!tbody) return;
        let trs = tbody.getElementsByTagName("tr");
        for (let i = 0; i < trs.length; i++) {
            let tr = trs[i];
            if (tr.getAttribute('data-normteil-name') === name && tr.style.display !== 'none') {
                tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
                let origBg = tr.style.backgroundColor;
                tr.style.backgroundColor = 'rgba(99, 102, 241, 0.3)';
                setTimeout(() => { tr.style.backgroundColor = origBg; }, 2000);
                break;
            }
        }
    }, 150);
};

window.filterNormteileByStatus = function(statusKey) {
    switchTab('normteile');
    let searchInput = document.getElementById('normteileSearch');
    if (searchInput) {
        searchInput.value = `#status:${statusKey}`;
        filterNormteile();
    }
};

window.openNormteileStatusModal = function(statusKey) {
    let modal = document.getElementById('normteileStatusModal');
    let titleEl = document.getElementById('normteileStatusModalTitle');
    let subtitleEl = document.getElementById('normteileStatusModalSubtitle');
    let bodyEl = document.getElementById('normteileStatusModalBody');
    let filterBtn = document.getElementById('normteileStatusModalFilterBtn');
    if (!modal || !bodyEl) return;

    let meta = {
        'to_order': {
            title: 'Muss bestellt werden',
            icon: 'fa-solid fa-circle-exclamation',
            color: 'var(--danger)',
            badgeBg: 'rgba(239, 68, 68, 0.2)',
            badgeColor: '#ef4444'
        },
        'ordered': {
            title: 'Bestellung unterwegs',
            icon: 'fa-solid fa-truck-fast',
            color: 'var(--warning)',
            badgeBg: 'rgba(245, 158, 11, 0.2)',
            badgeColor: '#f59e0b'
        },
        'ready': {
            title: 'Auf Vorrat / Ready',
            icon: 'fa-solid fa-check-circle',
            color: 'var(--success)',
            badgeBg: 'rgba(16, 185, 129, 0.2)',
            badgeColor: '#10b981'
        }
    }[statusKey] || {
        title: 'Normteile Übersicht',
        icon: 'fa-solid fa-boxes-stacked',
        color: 'var(--primary)',
        badgeBg: 'rgba(99, 102, 241, 0.2)',
        badgeColor: '#a5b4fc'
    };

    let matching = [];
    normteileData.forEach(row => {
        let nName = row['Normteil Name'];
        let nCat = row['Kategorie'];
        if (!nName || !nCat) return;

        let totalQty = 0;
        let partsUsing = [];
        bauteileData.forEach(b => {
            try {
                let reqs = JSON.parse(b['Benötigte Normteile'] || '[]');
                reqs.forEach(r => {
                    if (r.name === nName && r.cat === nCat) {
                        let q = parseInt(r.qty) || 1;
                        totalQty += q;
                        partsUsing.push({
                            name: b['Bauteil-Name'] || 'Unbenannt',
                            qty: q,
                            baugruppe: b['Baugruppe'] || '',
                            unterbaugruppe: b['Unterbaugruppe'] || ''
                        });
                    }
                });
            } catch(e) {}
        });

        if (totalQty === 0) return; // Nur benötigte Normteile

        let stock = parseInt(row['Bestand']) || 0;
        let ordered = parseInt(row['Bestellte Stückzahl (Zahl)']) || 0;
        let arrived = row['Angekommen (Check)'] === 'true' || row['Angekommen (Check)'] === true || row['Angekommen (Check)'] === 'Ja' || row['Angekommen (Check)'] === '1';

        let itemStatus = 'to_order';
        if (totalQty <= stock || (totalQty <= stock + ordered && arrived)) {
            itemStatus = 'ready';
        } else if (totalQty <= stock + ordered && !arrived) {
            itemStatus = 'ordered';
        } else {
            itemStatus = 'to_order';
        }

        if (itemStatus === statusKey) {
            let missing = Math.max(0, totalQty - stock - ordered);
            matching.push({
                row,
                name: nName,
                cat: nCat,
                totalQty,
                stock,
                ordered,
                arrived,
                missing,
                partsUsing
            });
        }
    });

    if (titleEl) {
        titleEl.innerHTML = `<i class="${meta.icon}" style="color: ${meta.color};"></i> Normteile: <strong>${meta.title}</strong>`;
    }
    if (subtitleEl) {
        subtitleEl.innerHTML = `${matching.length} Normteil${matching.length === 1 ? '' : 'e'} mit Status "${meta.title}"`;
    }

    if (filterBtn) {
        filterBtn.onclick = function() {
            closeNormteileStatusModal();
            filterNormteileByStatus(statusKey);
        };
        filterBtn.style.display = matching.length > 0 ? 'inline-flex' : 'none';
        filterBtn.innerHTML = `<i class="fa-solid fa-table-list"></i> In Tabelle filtern (${matching.length})`;
    }

    if (matching.length === 0) {
        bodyEl.innerHTML = `
            <div style="text-align: center; padding: 40px 20px; color: var(--text-muted);">
                <i class="fa-solid fa-boxes-stacked" style="font-size: 2.5rem; opacity: 0.3; margin-bottom: 12px; display: block;"></i>
                Keine Normteile mit dem Status "<strong>${meta.title}</strong>" vorhanden.
            </div>
        `;
        modal.classList.add('show');
        return;
    }

    // Group matching Normteile by Kategorie
    let grouped = {};
    matching.forEach(item => {
        let cat = item.cat || 'Sonstiges';
        if (!grouped[cat]) grouped[cat] = [];
        grouped[cat].push(item);
    });

    let html = '';
    const sortedCats = Object.keys(grouped).sort();

    sortedCats.forEach(cat => {
        let items = grouped[cat].sort((a, b) => a.name.localeCompare(b.name));
        html += `
            <div style="margin-bottom: 16px; background: rgba(255,255,255,0.02); border: 1px solid var(--border); border-radius: 8px; overflow: hidden;">
                <div style="background: rgba(255,255,255,0.05); padding: 8px 14px; font-weight: 700; font-size: 0.9rem; display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--border);">
                    <span style="color: var(--primary);"><i class="fa-solid fa-folder-tree" style="margin-right: 6px;"></i> ${cat}</span>
                    <span style="font-size: 0.75rem; background: ${meta.badgeBg}; color: ${meta.badgeColor}; padding: 2px 8px; border-radius: 10px; font-weight: 600;">${items.length} Normteil${items.length === 1 ? '' : 'e'}</span>
                </div>
                <div style="padding: 6px 12px;">
        `;

        items.forEach((item, idx) => {
            let escapedName = item.name.replace(/'/g, "\\'").replace(/"/g, "&quot;");
            let borderBottom = idx < items.length - 1 ? 'border-bottom: 1px solid rgba(255,255,255,0.05);' : '';
            
            // Build badges for quantity
            let badgesHtml = `<span style="font-size:0.75rem; background:rgba(255,255,255,0.06); padding:2px 6px; border-radius:4px; color:var(--text-main);" title="Gesamter Bedarf über alle Bauteile">Bedarf: <strong>${item.totalQty}x</strong></span>`;
            badgesHtml += `<span style="font-size:0.75rem; background:rgba(255,255,255,0.06); padding:2px 6px; border-radius:4px; color:var(--text-muted);" title="Aktueller Lagerbestand">Lager: ${item.stock}x</span>`;
            if (item.ordered > 0) {
                badgesHtml += `<span style="font-size:0.75rem; background:rgba(245, 158, 11, 0.15); color:#f59e0b; padding:2px 6px; border-radius:4px;" title="Bereits bestellte Stückzahl">Bestellt: ${item.ordered}x</span>`;
            }
            if (item.missing > 0) {
                badgesHtml += `<span style="font-size:0.75rem; background:rgba(239, 68, 68, 0.2); color:#ef4444; font-weight:bold; padding:2px 6px; border-radius:4px;" title="Noch zu bestellende Stückzahl">Fehlend: ${item.missing}x</span>`;
            }

            // Bauteile where it's used
            let usedListStr = '';
            if (item.partsUsing.length > 0) {
                let partsSummary = item.partsUsing.map(p => `${p.name} (${p.qty}x)`).join(', ');
                usedListStr = `<div style="font-size:0.72rem; color:var(--text-muted); margin-top:3px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${partsSummary}">
                    <i class="fa-solid fa-cube" style="font-size:0.65rem; margin-right:3px;"></i> Verbaut in: ${partsSummary}
                </div>`;
            }

            html += `
                <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 4px; ${borderBottom} gap: 10px;">
                    <div style="flex: 1; min-width: 0;">
                        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                            <a href="javascript:void(0)" onclick="jumpToNormteil('${escapedName}'); closeNormteileStatusModal();" style="font-weight: 700; color: var(--text-color); font-size: 0.85rem; text-decoration: none; border-bottom: 1px dashed currentcolor;" title="Zum Normteil in die Tabelle springen">${item.name}</a>
                            ${badgesHtml}
                        </div>
                        ${usedListStr}
                    </div>
                    <div style="display: flex; align-items: center; gap: 8px; white-space: nowrap;">
                        <button class="add-btn" style="padding: 4px 8px; font-size: 0.75rem; border-radius: 6px;" onclick="jumpToNormteil('${escapedName}'); closeNormteileStatusModal();" title="Zum Normteil in Tabelle springen">
                            <i class="fa-solid fa-arrow-right"></i>
                        </button>
                    </div>
                </div>
            `;
        });

        html += `
                </div>
            </div>
        `;
    });

    bodyEl.innerHTML = html;
    modal.classList.add('show');
};

window.closeNormteileStatusModal = function() {
    let modal = document.getElementById('normteileStatusModal');
    if (modal) modal.classList.remove('show');
};

window.filterNormteile = function() {
    let input = document.getElementById("normteileSearch");
    if (!input) return;
    let filter = input.value.toLowerCase().trim();
    let tbody = document.getElementById("normteileBody");
    if (!tbody) return;
    
    let trs = tbody.getElementsByTagName("tr");
    let currentGroupHeader = null;
    let anyVisibleInGroup = false;

    // Check if status filter is active
    let targetStatus = null;
    if (filter === '#missing' || filter === '#to_order' || filter === '#status:to_order' || filter === '#status:muss bestellt werden') {
        targetStatus = 'to_order';
    } else if (filter === '#ordered' || filter === '#status:ordered' || filter === '#status:bestellung unterwegs') {
        targetStatus = 'ordered';
    } else if (filter === '#ready' || filter === '#status:ready' || filter === '#status:auf vorrat / ready' || filter === '#status:auf vorrat') {
        targetStatus = 'ready';
    }

    for (let i = 0; i < trs.length; i++) {
        let tr = trs[i];
        if (tr.classList.contains('group-header')) {
            if (currentGroupHeader) {
                currentGroupHeader.style.display = (filter === '' || anyVisibleInGroup) ? "" : "none";
            }
            currentGroupHeader = tr;
            anyVisibleInGroup = false;
        } else {
            let isMatch = false;
            if (targetStatus) {
                let st = tr.getAttribute('data-status');
                isMatch = (st === targetStatus);
                if (filter === '#missing') {
                    isMatch = tr.getAttribute('data-missing') === 'true';
                }
            } else {
                let inputs = tr.getElementsByTagName("input");
                let selects = tr.getElementsByTagName("select");
                let textareas = tr.getElementsByTagName("textarea");
                let text = (tr.getAttribute('data-normteil-name') || '').toLowerCase() + " ";
                
                for (let j = 0; j < inputs.length; j++) {
                    if (inputs[j].type !== 'checkbox') text += (inputs[j].value || '').toLowerCase() + " ";
                }
                for (let j = 0; j < selects.length; j++) {
                    let sel = selects[j];
                    text += (sel.value || '').toLowerCase() + " ";
                    if (sel.selectedIndex >= 0 && sel.options[sel.selectedIndex]) {
                        text += (sel.options[sel.selectedIndex].text || '').toLowerCase() + " ";
                    }
                }
                for (let j = 0; j < textareas.length; j++) text += (textareas[j].value || '').toLowerCase() + " ";
                let tds = tr.getElementsByTagName("td");
                for (let j = 0; j < tds.length; j++) {
                    if (!tds[j].querySelector('select, input, textarea, button')) {
                        text += (tds[j].textContent || '').toLowerCase() + " ";
                    }
                }
                
                let tokens = filter.split(/\s+/).filter(Boolean);
                isMatch = tokens.every(tok => text.indexOf(tok) > -1);
            }
            
            if (isMatch) {
                tr.style.display = "";
                anyVisibleInGroup = true;
            } else {
                tr.style.display = "none";
            }
        }
    }
    if (currentGroupHeader) {
        currentGroupHeader.style.display = (filter === '' || anyVisibleInGroup) ? "" : "none";
    }
};
window.setSponsorFilter = function(filter) {
    currentSponsorFilter = filter;
    document.querySelectorAll('.filter-pills .pill-btn').forEach(btn => btn.classList.remove('active'));
    let b = null;
    if (filter === 'all') b = document.getElementById('filterSponAll');
    else if (filter === 'Bestätigt' || filter === 'confirmed') b = document.getElementById('filterSponConf');
    else if (filter === 'Angefragt') b = document.getElementById('filterSponAng');
    else if (filter === 'Abgesagt') b = document.getElementById('filterSponAbg');
    else if (filter === 'Offen' || filter === 'open') b = document.getElementById('filterSponOffen');
    if (b) b.classList.add('active');
    filterLieferanten();
};

window.filterLieferanten = function() {
    let input = document.getElementById("lieferantenSearch");
    let filter = input ? input.value.toLowerCase().trim() : '';
    let tbody = document.getElementById("lieferantenBody");
    if (!tbody) return;
    
    let trs = tbody.getElementsByTagName("tr");
    let currentGroupHeader = null;
    let anyVisibleInGroup = false;
    let zebraIdx = 0;

    for (let i = 0; i < trs.length; i++) {
        let tr = trs[i];
        if (tr.classList.contains('group-header')) {
            if (currentGroupHeader) {
                currentGroupHeader.style.display = ((filter === '' && (currentSponsorFilter === 'all' || !currentSponsorFilter)) || anyVisibleInGroup) ? "" : "none";
            }
            currentGroupHeader = tr;
            anyVisibleInGroup = false;
            zebraIdx = 0;
        } else {
            let rawStatus = tr.getAttribute('data-sponsor-status');
            let rowStatus = normalizeSaisonStatus(rawStatus);
            let activeFilter = currentSponsorFilter || 'all';
            
            // Check sponsor status filter
            let passesFilter = true;
            if (activeFilter === 'all') {
                passesFilter = true;
            } else if (activeFilter === 'Bestätigt' || activeFilter === 'confirmed') {
                passesFilter = rowStatus === 'Bestätigt';
            } else if (activeFilter === 'Angefragt') {
                passesFilter = rowStatus === 'Angefragt';
            } else if (activeFilter === 'Abgesagt') {
                passesFilter = rowStatus === 'Abgesagt';
            } else if (activeFilter === 'Offen' || activeFilter === 'open') {
                passesFilter = rowStatus === 'Offen';
            }
            
            if (!passesFilter) {
                tr.style.display = "none";
                continue;
            }
            
            let inputs = tr.getElementsByTagName("input");
            let selects = tr.getElementsByTagName("select");
            let textareas = tr.getElementsByTagName("textarea");
            let calculatedCells = tr.getElementsByClassName("calculated-list");
            let text = "";
            
            for (let j=0; j<inputs.length; j++) text += (inputs[j].value || '').toLowerCase() + " ";
            for (let j=0; j<textareas.length; j++) text += (textareas[j].value || '').toLowerCase() + " ";
            for (let j=0; j<selects.length; j++) {
                let sel = selects[j];
                text += (sel.value || '').toLowerCase() + " ";
                if (sel.selectedIndex >= 0 && sel.options[sel.selectedIndex]) {
                    text += (sel.options[sel.selectedIndex].text || '').toLowerCase() + " ";
                }
            }
            for (let j=0; j<calculatedCells.length; j++) text += (calculatedCells[j].textContent || '').toLowerCase() + " ";
            
            if (filter === '' || text.indexOf(filter) > -1) {
                tr.style.display = "";
                tr.classList.remove('zebra-odd', 'zebra-even');
                tr.classList.add(zebraIdx % 2 === 0 ? 'zebra-odd' : 'zebra-even');
                zebraIdx++;
                anyVisibleInGroup = true;
            } else {
                tr.style.display = "none";
            }
        }
    }
    if (currentGroupHeader) {
        currentGroupHeader.style.display = ((filter === '' && (currentSponsorFilter === 'all' || !currentSponsorFilter)) || anyVisibleInGroup) ? "" : "none";
    }
};
window.filterBauteile = function() {
    let input = document.getElementById("bauteileSearch");
    let filter = input ? input.value.toLowerCase().trim() : '';
    let qFilter = currentBauteilQuickFilter || 'all';
    let oFilter = (currentBauteilOwnerFilter || '').toLowerCase().trim();
    let hasActiveFilter = filter !== '' || qFilter !== 'all' || oFilter !== '';

    let tbody = document.getElementById("bauteileBody");
    if (!tbody) return;
    
    let trs = tbody.getElementsByTagName("tr");
    
    let currentGroupHeader = null;
    let currentSubGroupHeader = null;
    let currentGroupCollapsed = false;
    let anyVisibleInGroup = false;
    let anyVisibleInSubGroup = false;
    let zebraIdx = 0;

    const finalizeHeaders = () => {
        if (currentSubGroupHeader) {
            if (!hasActiveFilter) {
                currentSubGroupHeader.style.display = currentGroupCollapsed ? "none" : "";
            } else {
                currentSubGroupHeader.style.display = anyVisibleInSubGroup ? "" : "none";
            }
        }
        if (currentGroupHeader) {
            if (!hasActiveFilter) {
                currentGroupHeader.style.display = "";
                currentGroupHeader.classList.toggle('is-collapsed', currentGroupCollapsed);
            } else {
                currentGroupHeader.style.display = anyVisibleInGroup ? "" : "none";
                currentGroupHeader.classList.remove('is-collapsed');
            }
        }
    };

    for (let i = 0; i < trs.length; i++) {
        let tr = trs[i];
        
        if (tr.classList.contains('group-header')) {
            finalizeHeaders();
            currentGroupHeader = tr;
            currentSubGroupHeader = null;
            let gName = tr.getAttribute('data-group') || '';
            currentGroupCollapsed = collapsedBaugruppen.has(gName);
            anyVisibleInGroup = false;
            anyVisibleInSubGroup = false;
            zebraIdx = 0;
        } else if (tr.classList.contains('sub-group-header')) {
            if (currentSubGroupHeader) {
                if (!hasActiveFilter) {
                    currentSubGroupHeader.style.display = currentGroupCollapsed ? "none" : "";
                } else {
                    currentSubGroupHeader.style.display = anyVisibleInSubGroup ? "" : "none";
                }
            }
            currentSubGroupHeader = tr;
            anyVisibleInSubGroup = false;
            zebraIdx = 0;
        } else {
            if (!hasActiveFilter) {
                if (currentGroupCollapsed) {
                    tr.style.display = "none";
                } else {
                    tr.style.display = "";
                    tr.classList.remove('zebra-odd', 'zebra-even');
                    tr.classList.add(zebraIdx % 2 === 0 ? 'zebra-odd' : 'zebra-even');
                    zebraIdx++;
                    anyVisibleInGroup = true;
                    anyVisibleInSubGroup = true;
                }
                continue;
            }

            let rowStatus = tr.getAttribute('data-status') || 'Nicht begonnen';
            let isCritRow = tr.getAttribute('data-critical') === 'true';
            let rowOwner = (tr.getAttribute('data-owner') || '').toLowerCase().trim();

            let passesQuick = true;
            if (qFilter === 'crit') passesQuick = isCritRow;
            else if (qFilter === 'cad') passesQuick = ['Nicht begonnen', 'Designing', 'Fertigungszeichnung', 'Kontrolle'].includes(rowStatus);
            else if (qFilter === 'order') passesQuick = ['Zu bestellen', 'Bestellt'].includes(rowStatus);
            else if (qFilter === 'prod') passesQuick = ['In Fertigung', 'In Lieferung'].includes(rowStatus);
            else if (qFilter === 'done') passesQuick = ['Im Lager', 'Assembled', 'Fertig montiert'].includes(rowStatus);

            let passesOwner = oFilter === '' || rowOwner === oFilter;

            let passesSearch = true;
            if (filter !== '') {
                if (filter.startsWith('#status:')) {
                    let targetStatus = filter.replace('#status:', '').trim().toLowerCase();
                    passesSearch = rowStatus.toLowerCase() === targetStatus;
                } else if (filter === '#critical' || filter === '#kritisch') {
                    passesSearch = isCritRow;
                } else {
                    let inputs = tr.getElementsByTagName("input");
                    let selects = tr.getElementsByTagName("select");
                    let textareas = tr.getElementsByTagName("textarea");
                    let readonlyCells = tr.getElementsByClassName("readonly");
                    let text = [
                        tr.getAttribute('data-group') || '',
                        tr.getAttribute('data-subgroup') || '',
                        tr.getAttribute('data-normsearch') || ''
                    ].join(' ').toLowerCase() + " ";
                    
                    for (let j = 0; j < inputs.length; j++) {
                        if (inputs[j].type !== 'checkbox') text += (inputs[j].value || '').toLowerCase() + " ";
                    }
                    for (let j = 0; j < selects.length; j++) {
                        let sel = selects[j];
                        let sval = (sel.value || '').trim();
                        if (sval && sval !== 'ADD_NEW') {
                            text += sval.toLowerCase() + " ";
                            if (sel.selectedIndex >= 0 && sel.options[sel.selectedIndex]) {
                                text += (sel.options[sel.selectedIndex].text || '').toLowerCase() + " ";
                            }
                        }
                    }
                    for (let j = 0; j < textareas.length; j++) {
                        text += (textareas[j].value || '').toLowerCase() + " ";
                    }
                    for (let j = 0; j < readonlyCells.length; j++) {
                        text += (readonlyCells[j].textContent || '').toLowerCase() + " ";
                    }

                    let tokens = filter.split(/\s+/).filter(Boolean);
                    passesSearch = tokens.every(tok => text.indexOf(tok) > -1);
                }
            }
            
            if (passesQuick && passesOwner && passesSearch) {
                tr.style.display = "";
                tr.classList.remove('zebra-odd', 'zebra-even');
                tr.classList.add(zebraIdx % 2 === 0 ? 'zebra-odd' : 'zebra-even');
                zebraIdx++;
                anyVisibleInGroup = true;
                anyVisibleInSubGroup = true;
            } else {
                tr.style.display = "none";
            }
        }
    }
    finalizeHeaders();
};

// --- TEXT EDITOR MODAL ---
let currentTextType = null;
let currentTextIndex = null;
let currentTextCol = null;

function openTextModal(type, index, col) {
    if (sessionStorage.getItem('suspension_readonly') === 'true') return;
    currentTextType = type;
    currentTextIndex = index;
    currentTextCol = col;
    let val = '';
    if (type === 'bauteile') {
        val = bauteileData[index][col] || '';
        if (col === 'Notizen') val = stripBauteilNotizenMeta(val);
    }
    else if (type === 'lieferanten') {
        val = lieferantenData[index][col] || '';
        if (col === 'Notizen') {
            val = (val || '').replace(/<!--saison:(.*?)-->/g, '').replace(/\[Saison: (.*?)\]/g, '').trim();
        }
    }
    else if (type === 'normteile') val = normteileData[index][col] || '';
    
    document.getElementById('textModalTitle').innerText = col + ' bearbeiten';
    document.getElementById('largeTextEditor').value = val;
    document.getElementById('textModal').classList.add('show');
}

function closeTextModal() {
    document.getElementById('textModal').classList.remove('show');
}

function saveTextModal() {
    let val = document.getElementById('largeTextEditor').value;
    if (currentTextType === 'bauteile') { updateB(currentTextIndex, currentTextCol, val); renderBauteile(); }
    else if (currentTextType === 'lieferanten') { updateL(currentTextIndex, currentTextCol, val); renderLieferanten(); }
    else if (currentTextType === 'normteile') { updateN(currentTextIndex, currentTextCol, val); renderNormteile(); }
    closeTextModal();
}

function addNormteilRow() { openAddNormteilModal(); }

window.openAddNormteilModal = function() {
    if (sessionStorage.getItem('suspension_readonly') === 'true') return;
    document.getElementById('addNormteilModal').style.display = '';
    document.getElementById('addNormteilModal').classList.add('show');
    document.getElementById('newNormteilKatInput').value = '';
    document.getElementById('newNormteilNameInput').value = '';
    updateNormteilKatSuggestions();
};

window.closeAddNormteilModal = function() {
    try {
        document.getElementById('addNormteilModal').classList.remove('show');
    } catch(e) {}
};

window.saveAddNormteilModal = function() {
    try {
        let kat = document.getElementById('newNormteilKatInput').value.trim() || 'Sonstige';
        let name = document.getElementById('newNormteilNameInput').value.trim();
        
        if (!name) { alert("Bitte einen Normteilnamen eingeben!"); return; }
        
        pushHistory();
        let newRow = {};
        normteileColumns.forEach(c => newRow[c] = "");
        newRow["Kategorie"] = kat;
        newRow["Normteil Name"] = name;
        
        normteileData.push(newRow);
        markDirty();
        renderNormteile();
        closeAddNormteilModal();
    } catch(e) {
        alert("Error: " + e.message);
    }
};

window.updateNormteilKatSuggestions = function() {
    const list = document.getElementById('normteilKatList');
    if (!list) return;
    const unique = [...new Set(normteileData.map(n => n["Kategorie"] || 'Sonstige'))].sort();
    list.innerHTML = unique.map(v => `<option value="${v}">`).join('');
};

function addNormteilColumn() {
    openAddColumnModal('normteile');
}

function delNormteilColumn(colName) {
    if (confirm(`Möchtest du die Spalte '${colName}' wirklich komplett löschen?`)) {
        pushHistory();
        normteileColumns = normteileColumns.filter(c => c !== colName);
        markDirty();
        normteileData.forEach(row => { delete row[colName]; });
        renderNormteile();
    }
}

function delN(index) {
    if(confirm("Normteil wirklich löschen?")) {
        pushHistory();
        if (normteileData[index] && normteileData[index].id) {
            explicitDeletedIds.normteile.add(normteileData[index].id);
        }
        normteileData.splice(index, 1);
        markDirty();
        renderNormteile();
    }
}

window.updateUnterbaugruppe = function(baugruppe, unterbaugruppe, col, val) {
    bauteileData.forEach((row, idx) => {
        let g = row["Baugruppe"] || 'Sonstiges';
        let ug = row["Unterbaugruppe"] || 'Keine';
        if (g === baugruppe && ug === unterbaugruppe) {
            row[col] = val;
            let dates = calculateDates(row);
            let dK = document.getElementById('date-kontrolle-' + idx);
            let dA = document.getElementById('date-abschick-' + idx);
            let dL = document.getElementById('date-liefer-' + idx);
            if(dK) dK.innerHTML = dates.kontrolle < new Date() ? `<span style="color:var(--danger);font-weight:bold">${dates.kontrolle.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})} (Überfällig)</span>` : dates.kontrolle.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'});
            if(dA) dA.innerText = dates.abschickdatum.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'});
            if(dL) dL.innerText = dates.lieferdatum.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'});
        }
    });
    markDirty();
    updateDashboard();
};


// --- GANTT DIAGRAMM LOGIK ---
window.updateGanttFilters = function() {
    let select = document.getElementById('ganttGroupFilter');
    if (!select) return;
    let currentVal = select.value || 'ALL';
    const uniqueGroups = [...new Set(bauteileData.map(b => b["Baugruppe"] || 'Sonstiges'))].sort();
    let html = '<option value="ALL">Alle Baugruppen</option>';
    uniqueGroups.forEach(g => {
        html += `<option value="${g}" ${g === currentVal ? 'selected' : ''}>${g}</option>`;
    });
    select.innerHTML = html;
};

window.renderGanttSummary = function() {
    let container = document.getElementById('ganttSummaryContainer');
    if (!container || bauteileData.length === 0) return;
    
    // Pick top 6 parts sorted by earliest design deadline
    let sorted = [...bauteileData].map(b => {
        let dates = b.dates || calculateDates(b);
        return { ...b, dates };
    }).filter(b => b["Status"] !== 'Fertig montiert').sort((a, b) => a.dates.kontrolle - b.dates.kontrolle).slice(0, 20);

    let today = new Date();
    today.setHours(0,0,0,0);
    let target = new Date(targetDate);
    target.setHours(0,0,0,0);
    
    let totalSpan = Math.max(1, target - today);

    let dfDate = dfDateGlobal;
    let dfPct = ((dfDate - today) / totalSpan) * 100;

    let html = `<table class="gantt-table" style="margin-top: 5px;">
        <thead>
            <tr>
                <th class="gantt-left-col" style="width: 240px; min-width: 240px; max-width: 240px; background: #0f172a !important;">Kritische Bauteile (Top 20)</th>
                <th style="width: 100%; text-align: left; padding-left: 15px; color: #cbd5e1;">Zeitstrahl (Heute <i class="fa-solid fa-arrow-right" style="font-size: 0.7rem;"></i> <span style="color:#10b981;">Design Freeze</span> <i class="fa-solid fa-arrow-right" style="font-size: 0.7rem;"></i> <span style="color:#10b981;">Target: ${target.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})}</span>)</th>
            </tr>
        </thead>
        <tbody>`;

    sorted.forEach(p => {
        let name = p["Bauteil-Name"] || 'Unbenannt';
        let bg = p["Baugruppe"] || 'Sonstiges';
        let dK = p.dates.kontrolle;
        let dA = p.dates.abschickdatum;
        let dL = p.dates.lieferdatum;
        
        let startCAD = Math.max(0, Math.min(100, ((dK - today) / totalSpan) * 100));
        let endCAD = Math.max(0, Math.min(100, ((dA - today) / totalSpan) * 100));
        let endFert = Math.max(0, Math.min(100, ((dL - today) / totalSpan) * 100));
        let endAss = Math.max(0, Math.min(100, ((p.dates.targetDatum - today) / totalSpan) * 100));
        
        let wCAD = Math.max(2, endCAD - startCAD);
        let wFert = Math.max(2, endFert - endCAD);
        let wAss = Math.max(2, endAss - endFert);

        let status = p["Status"] || 'Ausstehend';
        let escapedName = name.replace(/'/g, "\\'").replace(/"/g, "&quot;");
        
        let trStyle = '';
        let isBehind = false;
        let todayNoTime = new Date();
        todayNoTime.setHours(0,0,0,0);
        
        if (['Nicht begonnen', 'Designing', 'Fertigungszeichnung'].includes(status) && todayNoTime > dK) isBehind = true;
        else if (['Kontrolle', 'Zu bestellen'].includes(status) && todayNoTime > dA) isBehind = true;
        else if (['Bestellt', 'In Fertigung', 'In Lieferung'].includes(status) && todayNoTime > dL) isBehind = true;
        else if (['Im Lager', 'Assembled'].includes(status) && todayNoTime > target) isBehind = true;

        if (status === 'Fertig montiert') {
            trStyle = 'opacity: 0.4;';
        } else if (isBehind) {
            trStyle = 'background-color: rgba(239, 68, 68, 0.15);';
        } else if (['Bestellt', 'In Fertigung', 'In Lieferung'].includes(status)) {
            trStyle = 'opacity: 0.6; background-color: rgba(59, 130, 246, 0.15);';
        }

        html += `<tr style="${trStyle}">
            <td class="gantt-left-col" style="width: 240px; min-width: 240px; max-width: 240px;">
                <div style="font-size: 0.7rem; color: #94a3b8; font-weight: 600;">${bg}</div>
                <a href="javascript:void(0)" onclick="jumpToBauteil('${escapedName}')" style="font-weight: 700; color: white; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-decoration: none; border-bottom: 1px dashed currentcolor; display: block;" title="${name}">${name}</a>
            </td>
            <td class="gantt-time-cell" style="padding: 6px 12px !important;">
                <div style="position: relative; width: 100%; height: 26px; background: rgba(0,0,0,0.25); border-radius: 6px; overflow: hidden; display: flex; border: 1px solid rgba(255,255,255,0.05);">
                    ${dfPct >= 0 && dfPct <= 100 ? `<div style="position: absolute; left: ${dfPct}%; top: 0; bottom: 0; border-left: 2px dashed #10b981; z-index: 10;" title="Design Freeze (${dfDate.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})})"></div>` : ''}
                    <div style="position: absolute; left: 100%; top: 0; bottom: 0; border-left: 2px dashed #10b981; z-index: 10; margin-left: -2px;" title="Rolling Chassis Target (${target.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})})"></div>
                    <div style="width: ${startCAD}%; background: transparent;"></div>
                    <div class="gantt-seg-kontrolle" style="width: ${wCAD}%; height: 100%; display: flex; align-items: center; justify-content: center; font-size: 0.65rem; color: white; font-weight: bold; border-radius: 4px;" title="Kontrolle bis ${dA.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})}">K</div>
                    <div class="gantt-seg-fertigung" style="width: ${wFert}%; height: 100%; display: flex; align-items: center; justify-content: center; font-size: 0.65rem; color: white; font-weight: bold; border-radius: 4px;" title="Fertigung bis ${dL.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})}">Fertigung</div>
                    <div class="gantt-seg-assembly" style="width: ${wAss}%; height: 100%; display: flex; align-items: center; justify-content: center; font-size: 0.65rem; color: white; font-weight: bold; border-radius: 4px;" title="Montage bis ${target.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})}">Ass</div>
                </div>
            </td>
        </tr>`;
    });

    html += `</tbody></table>`;
    container.innerHTML = html;
};

function getWeekNum(d) {
    d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay()||7));
    var yearStart = new Date(Date.UTC(d.getUTCFullYear(),0,1));
    var weekNo = Math.ceil(( ( (d - yearStart) / 86400000) + 1)/7);
    return weekNo;
}

window.renderGanttChart = function() {
    let container = document.getElementById('ganttChartContainer');
    if (!container) return;
    
    let filterGroup = (document.getElementById('ganttGroupFilter') || {}).value || 'ALL';
    let viewScale = (document.getElementById('ganttViewScale') || {}).value || 'weeks';
    
    let filtered = bauteileData.filter(b => filterGroup === 'ALL' || (b["Baugruppe"] || 'Sonstiges') === filterGroup);
    if (filtered.length === 0) {
        container.innerHTML = '<div style="padding: 30px; text-align: center; color: #94a3b8;">Keine Bauteile gefunden</div>';
        return;
    }

    let today = new Date();
    today.setHours(0,0,0,0);
    let target = new Date(targetDate);
    target.setHours(0,0,0,0);

    // Find min and max date
    let minDate = new Date(today);
    minDate.setDate(minDate.getDate() - 7); // Start 1 week before today
    let maxDate = new Date(target);
    maxDate.setDate(maxDate.getDate() + 7);

    filtered.forEach(b => {
        let dates = b.dates || calculateDates(b);
        let cadStart = new Date(dates.kontrolle);
        cadStart.setDate(cadStart.getDate() - 14);
        if (cadStart < minDate) minDate = new Date(cadStart);
        if (dates.targetDatum && dates.targetDatum > maxDate) {
            maxDate = new Date(dates.targetDatum);
            maxDate.setDate(maxDate.getDate() + 7);
        }
    });

    // Align minDate to Monday
    let day = minDate.getDay() || 7;
    if (day !== 1) minDate.setHours(-24 * (day - 1));

    let dfDate = dfDateGlobal;
    
    // Ensure dfDate is within timeline bounds
    if (dfDate < minDate) {
        minDate = new Date(dfDate);
        minDate.setDate(minDate.getDate() - 7);
        let day = minDate.getDay() || 7;
        if (day !== 1) minDate.setHours(-24 * (day - 1));
    }
    if (dfDate > maxDate) {
        maxDate = new Date(dfDate);
        maxDate.setDate(maxDate.getDate() + 7);
    }
    
    let totalMs = maxDate - minDate;
    if (totalMs <= 0) totalMs = 1;

    let dfPct = ((dfDate - minDate) / totalMs) * 100;

    // Generate columns
    let cols = [];
    let curr = new Date(minDate);
    while (curr < maxDate) {
        let next = new Date(curr);
        if (viewScale === 'weeks') {
            next.setDate(next.getDate() + 7);
            cols.push({
                label: `KW ${getWeekNum(curr)}`,
                sub: curr.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit'}),
                start: new Date(curr),
                end: new Date(next)
            });
        } else {
            next.setMonth(next.getMonth() + 1);
            cols.push({
                label: curr.toLocaleDateString('de-DE', {month: 'short', year: '2-digit'}),
                sub: '',
                start: new Date(curr),
                end: new Date(next)
            });
        }
        curr = next;
        if (cols.length > 50) break; // limit safety
    }

    let todayPct = Math.max(0, Math.min(100, ((today - minDate) / totalMs) * 100));
    let targetPct = Math.max(0, Math.min(100, ((target - minDate) / totalMs) * 100));

    let html = `<table class="gantt-table">
        <thead>
            <tr>
                <th class="gantt-left-col">Bauteil & Baugruppe</th>`;
                
    cols.forEach(c => {
        html += `<th class="gantt-time-header">
            <div>${c.label}</div>
            <div style="font-size: 0.65rem; color: #64748b; font-weight: normal;">${c.sub}</div>
        </th>`;
    });

    html += `</tr>
        </thead>
        <tbody>`;

    const groups = [...new Set(filtered.map(b => b["Baugruppe"] || 'Sonstiges'))].sort();
    let isFirstRow = true;
    
    groups.forEach(g => {
        let gParts = filtered.filter(b => (b["Baugruppe"] || 'Sonstiges') === g);
        html += `<tr style="background: rgba(15, 23, 42, 0.9);">
            <td class="gantt-left-col" style="font-weight: 800; color: #6366f1; font-size: 0.9rem; padding: 12px 14px; border-bottom: 2px solid #334155;">
                <i class="fa-solid fa-folder-open" style="margin-right: 6px;"></i> ${g} (${gParts.length})
            </td>
            <td colspan="${cols.length}" style="background: rgba(15, 23, 42, 0.4); border-bottom: 2px solid #334155;"></td>
        </tr>`;

        gParts.forEach((p, pIdx) => {
            let name = p["Bauteil-Name"] || 'Unbenannt';
            let ub = p["Unterbaugruppe"] || 'Keine';
            let status = p["Status"] || 'Nicht begonnen';
            let dates = p.dates || calculateDates(p);
            
            let dK = dates.kontrolle;
            let dA = dates.abschickdatum;
            let dL = dates.lieferdatum;
            
            let cadStart = new Date(dK);
            cadStart.setDate(cadStart.getDate() - 14); // estimate 2 weeks CAD before kontrolle
            
            let startPct = Math.max(0, Math.min(100, ((cadStart - minDate) / totalMs) * 100));
            let tDatum = dates.targetDatum;
            let endPct = Math.max(0, Math.min(100, ((tDatum - minDate) / totalMs) * 100));
            let barWidthPct = Math.max(2, endPct - startPct);
            
            let spanMs = tDatum - cadStart;
            if (spanMs <= 0) spanMs = 1;
            
            let pCAD = Math.max(0, Math.min(100, ((dK - cadStart) / spanMs) * 100));
            let pKont = Math.max(0, Math.min(100, ((dA - dK) / spanMs) * 100));
            let pFert = Math.max(0, Math.min(100, ((dL - dA) / spanMs) * 100));
            let pAss = Math.max(0, Math.min(100, ((tDatum - dL) / spanMs) * 100));

            let statusBadge = '';
            if (status === 'Assembled' || status === 'Fertig montiert') {
                statusBadge = `<span style="background: #059669; color: white; padding: 2px 6px; border-radius: 4px; font-size: 0.65rem; margin-left: 6px;"><i class="fa-solid fa-check"></i> Fertig</span>`;
            } else if (status === 'In Arbeit' || status === 'Fertigung / Warten') {
                statusBadge = `<span style="background: #2563eb; color: white; padding: 2px 6px; border-radius: 4px; font-size: 0.65rem; margin-left: 6px;">In Arbeit</span>`;
            } else {
                statusBadge = `<span style="background: #475569; color: #cbd5e1; padding: 2px 6px; border-radius: 4px; font-size: 0.65rem; margin-left: 6px;">Ausstehend</span>`;
            }

            let tooltipText = `${name} (${g} / ${ub})&#10;----------------------------&#10;🟣 Design/CAD: bis ${dK.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})}&#10;🟡 Kontrolle/Puffer: ${p["Kontrollzeit & Puffer"] || p["Kontrolle"] || 0} Tage (bis ${dA.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})})&#10;🔵 Fertigung: ${p["Fertigungsdauer"] || p["Fertigungsdauer / Lieferzeit"] || 0} Tage (bis ${dL.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})})&#10;🟢 Assembly/Montage: ${parseInt(p["Assembly Zeit"]||0)+parseInt(p["Montage Zeit"]||0)} Tage (bis ${tDatum.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})})`;

            let escapedName = name.replace(/'/g, "\\'").replace(/"/g, "&quot;");
            
            let trStyle = '';
            let isBehind = false;
            let todayNoTime = new Date();
            todayNoTime.setHours(0,0,0,0);
            
            if (['Nicht begonnen', 'Designing', 'Fertigungszeichnung'].includes(status) && todayNoTime > dK) isBehind = true;
            else if (['Kontrolle', 'Zu bestellen'].includes(status) && todayNoTime > dA) isBehind = true;
            else if (['Bestellt', 'In Fertigung', 'In Lieferung'].includes(status) && todayNoTime > dL) isBehind = true;
            else if (['Im Lager', 'Assembled'].includes(status) && todayNoTime > tDatum) isBehind = true;

            if (status === 'Fertig montiert') {
                trStyle = 'opacity: 0.4;';
            } else if (isBehind) {
                trStyle = 'background-color: rgba(239, 68, 68, 0.15);';
            } else if (['Bestellt', 'In Fertigung', 'In Lieferung'].includes(status)) {
                trStyle = 'opacity: 0.6; background-color: rgba(59, 130, 246, 0.15);';
            }

            html += `<tr style="${trStyle}">
                <td class="gantt-left-col" style="padding: 8px 14px;">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                        <a href="javascript:void(0)" onclick="jumpToBauteil('${escapedName}')" style="font-weight: 700; color: var(--text-color); font-size: 0.85rem; text-decoration: none; border-bottom: 1px dashed currentcolor;" title="Zur Planung springen">${name}</a>
                        ${statusBadge}
                    </div>
                    <div style="font-size: 0.7rem; color: #64748b; margin-top: 2px;"><i class="fa-solid fa-turn-up" style="transform: rotate(90deg); margin-right: 4px;"></i> ${ub}</div>
                </td>
                <td colspan="${cols.length}" class="gantt-time-cell">
                    <div class="gantt-timeline-container">
                        ${todayPct >= 0 && todayPct <= 100 ? `<div class="gantt-today-line" style="left: ${todayPct}%;" title="Heute (${today.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})})"></div>` : ''}
                        ${targetPct >= 0 && targetPct <= 100 ? `<div class="gantt-target-line" style="left: ${targetPct}%;" title="Rolling Chassis Target (${target.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})})">${isFirstRow ? `<div style="position: absolute; top: -20px; left: 4px; font-size: 0.65rem; color: #10b981; font-weight: bold; white-space: nowrap; z-index: 20;">Rolling Chassis</div>` : ''}</div>` : ''}
                        ${dfPct >= 0 && dfPct <= 100 ? `<div class="gantt-target-line" style="left: ${dfPct}%;" title="Design Freeze (${dfDate.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'})})">${isFirstRow ? `<div style="position: absolute; top: -20px; left: 4px; font-size: 0.65rem; color: #10b981; font-weight: bold; white-space: nowrap; z-index: 20;">Design Freeze</div>` : ''}</div>` : ''}
                        
                        <div class="gantt-bar-wrapper" style="left: ${startPct}%; width: ${barWidthPct}%;" title="${tooltipText}">
                            <div class="gantt-seg gantt-seg-cad" style="width: ${pCAD}%;">CAD</div>
                            <div class="gantt-seg gantt-seg-kontrolle" style="width: ${pKont}%;">K</div>
                            <div class="gantt-seg gantt-seg-fertigung" style="width: ${pFert}%;">Fertigung</div>
                            <div class="gantt-seg gantt-seg-assembly" style="width: ${pAss}%;">Ass</div>
                        </div>
                    </div>
                </td>
            </tr>`;
            
            isFirstRow = false;
        });
    });

    html += `</tbody></table>`;
    container.innerHTML = html;
};

function logout() {
    sessionStorage.removeItem('suspension_auth');
    sessionStorage.removeItem('suspension_pw');
    sessionStorage.removeItem('suspension_readonly');
    location.href = location.pathname + "?v=" + new Date().getTime();
}

// --- DOWNLOAD / EXPORT FEATURE ---
window.openDownloadModal = function() {
    const modal = document.getElementById('downloadModal');
    if (modal) modal.classList.add('show');
};

window.closeDownloadModal = function() {
    const modal = document.getElementById('downloadModal');
    if (modal) modal.classList.remove('show');
};

function escapeCsvCell(val) {
    if (val === null || val === undefined) return '';
    let s = String(val).replace(/\r?\n/g, ' | ').trim();
    if (s.includes(';') || s.includes('"') || s.includes('\n')) {
        return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
}

function triggerFileDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

window.downloadExport = function(format) {
    const isReadOnly = sessionStorage.getItem('suspension_readonly') === 'true' && sessionStorage.getItem('suspension_auth') !== 'true';
    const now = new Date();
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}`;
    const fmtDeDate = (d) => d instanceof Date && !isNaN(d.getTime())
        ? d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
        : '';

    if (format === 'bauteile_csv') {
        const sorted = [...bauteileData].sort((a, b) => {
            let gCmp = (a['Baugruppe'] || 'Sonstiges').localeCompare(b['Baugruppe'] || 'Sonstiges');
            if (gCmp !== 0) return gCmp;
            let uCmp = (a['Unterbaugruppe'] || 'Keine').localeCompare(b['Unterbaugruppe'] || 'Keine');
            if (uCmp !== 0) return uCmp;
            return (a['Bauteil-Name'] || '').localeCompare(b['Bauteil-Name'] || '');
        });

        const baseCols = bauteileColumns.filter(c => c !== 'id');
        const headers = [];
        baseCols.forEach(c => {
            headers.push(displayCol(c));
            if (c === 'Status') {
                headers.push('Fertig zur Kontrolle (CAD)', 'Spät. Abschickdatum', 'Spät. Lieferdatum');
            }
        });

        const lines = [headers.map(escapeCsvCell).join(';')];
        sorted.forEach(row => {
            const dates = calculateDates(row);
            const cells = [];
            baseCols.forEach(c => {
                let v = row[c] ?? '';
                if (c === 'Notizen') {
                    v = stripBauteilNotizenMeta(v);
                } else if (c === 'Benötigte Normteile') {
                    try {
                        let arr = JSON.parse(v || '[]');
                        v = Array.isArray(arr) ? arr.map(n => `${n.qty || 1}x ${n.name || ''}${n.cat ? ' (' + n.cat + ')' : ''}`).join(', ') : '';
                    } catch (e) {}
                }
                cells.push(escapeCsvCell(v));
                if (c === 'Status') {
                    cells.push(
                        escapeCsvCell(fmtDeDate(dates.kontrolle)),
                        escapeCsvCell(fmtDeDate(dates.abschickdatum)),
                        escapeCsvCell(fmtDeDate(dates.lieferdatum))
                    );
                }
            });
            lines.push(cells.join(';'));
        });

        triggerFileDownload(`CTM_Suspension_Bauteile_${stamp}.csv`, '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8;');
    } else if (format === 'lieferanten_csv') {
        if (isReadOnly) return;
        const cols = lieferantenColumns.filter(c => c !== 'id');
        const lines = [cols.map(c => escapeCsvCell(displayCol(c))).join(';')];
        lieferantenData.forEach(row => {
            const cells = cols.map(c => {
                let v = row[c] ?? '';
                if (c === 'Notizen') v = String(v).replace(/<!--saison:(.*?)-->/g, '').replace(/\[Saison: (.*?)\]/g, '').trim();
                return escapeCsvCell(v);
            });
            lines.push(cells.join(';'));
        });
        triggerFileDownload(`CTM_Suspension_Lieferanten_${stamp}.csv`, '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8;');
    } else if (format === 'normteile_csv') {
        const cols = normteileColumns.filter(c => c !== 'id');
        const headers = [...cols.map(c => displayCol(c)), 'Gesamtbedarf im Fahrzeug'];
        const lines = [headers.map(escapeCsvCell).join(';')];
        normteileData.forEach(row => {
            let nName = row['Normteil Name'] || '';
            let totalQty = 0;
            if (nName) {
                bauteileData.forEach(b => {
                    try {
                        let arr = JSON.parse(b['Benötigte Normteile'] || '[]');
                        arr.forEach(it => {
                            if ((it.name || '').trim() === nName.trim()) totalQty += (parseInt(it.qty) || 0);
                        });
                    } catch (e) {}
                });
            }
            const cells = [...cols.map(c => escapeCsvCell(row[c] ?? '')), escapeCsvCell(totalQty)];
            lines.push(cells.join(';'));
        });
        triggerFileDownload(`CTM_Suspension_Normteile_${stamp}.csv`, '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8;');
    } else if (format === 'full_json') {
        const payload = {
            exportedAt: now.toISOString(),
            rollingChassisTarget: savedDate,
            designFreeze: savedDFDate,
            bauteile: bauteileData.map(r => ({ ...r, Notizen: stripBauteilNotizenMeta(r['Notizen'] || '') })),
            normteile: normteileData
        };
        if (!isReadOnly) {
            payload.lieferanten = lieferantenData;
        }
        triggerFileDownload(`CTM_Suspension_Backup_${stamp}.json`, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8;');
    }

    closeDownloadModal();
};
