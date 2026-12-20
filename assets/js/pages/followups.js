/* ============================================================
   UMRAH BUILDER — FOLLOWUPS (v5 — Kanban Pipeline)
   ⭐ Drag-drop kanban + Avatar team + Card design
   ============================================================ */

let followViewMode = 'kanban';       // 'kanban' | 'list'
let followKanbanSortable = null;

function normalizeLeadStatus(status) {
  const raw = String(status || '').trim().toLowerCase();
  const key = raw.replace(/[\s-]+/g, '_');
  if (key === 'interested') return 'qualified';
  if (key === 'quotation_sent') return 'quoted';
  if (LEAD_STATUSES[key]) return key;
  const matchingStatus = Object.entries(LEAD_STATUSES).find(([, config]) =>
    String(config.label || '').trim().toLowerCase() === raw
  );
  return matchingStatus ? matchingStatus[0] : 'new';
}

function normalizeLeadPriority(priority) {
  const value = String(priority || 'warm').trim().toLowerCase();
  return ({ high: 'hot', medium: 'warm', low: 'cold' })[value] || value;
}

function normalizeFollowupDate(value) {
  if (!value) return '';
  if (typeof value === 'number' || /^\d{10,13}$/.test(String(value))) {
    const raw = String(value);
    const timestamp = Number(value) * (raw.length === 10 ? 1000 : 1);
    const date = new Date(timestamp);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
  }
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

function getFollowupDeadline(followup) {
  return normalizeFollowupDate(followup.nextDate || followup.date);
}

function getFollowupEntryDate(followup) {
  return normalizeFollowupDate(followup.date || followup.createdAt || followup.nextDate);
}

function isLeadOpen(f) {
  return !f.completed && !['won', 'lost', 'hold'].includes(normalizeLeadStatus(f.status));
}

function getLeadActivity(f) {
  return (f.activities || []).slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0] || null;
}

function isFollowupOverdue(f) {
  const deadline = getFollowupDeadline(f);
  return isLeadOpen(f) && deadline && deadline < today();
}

function hasEligibleLeadOwner(f) {
  return TEAM_MEMBERS.some(member => String(member.id) === String(f.assignedTo || ''));
}

function autoAssignLead() {
  if (!TEAM_MEMBERS.length) return '';
  const counts = TEAM_MEMBERS.map(m => ({
    ...m,
    count: STORE.followups.filter(f => isLeadOpen(f) && String(f.assignedTo || '') === String(m.id)).length
  }));
  counts.sort((a, b) => a.count - b.count);
  return counts[0].id || '';
}

/* ==================== LOAD TEAM MEMBERS ==================== */
async function loadTeamMembers() {
  try {
    if (typeof dbGetAllUserProfiles === 'function') {
      const profiles = await dbGetAllUserProfiles();
      const list = [];
      Object.values(profiles || {}).forEach(p => {
        if (p.uid && String(p.role || '').toLowerCase() !== 'accountant') {
          list.push({
            id: p.uid,
            name: p.name || p.email?.split('@')[0] || 'User',
            role: p.role || 'staff',
            photo: p.photo || ''
          });
        }
      });
      if (list.length) {
        TEAM_MEMBERS = list;
        const needsAssignment = (STORE.followups || []).filter(f => !hasEligibleLeadOwner(f));
        if (needsAssignment.length) {
          for (const f of needsAssignment) {
            const assignedTo = autoAssignLead();
            if (assignedTo) {
              f.assignedTo = assignedTo;
              f.updatedAt = Date.now();
              await dbSave(STORES.followups, f);
            }
          }
          STORE.followups = await dbGetAll(STORES.followups);
        }
        if ($('page-followups')?.classList.contains('act')) renderFollowups();
      }
    }
  } catch (e) {
    console.warn('loadTeamMembers failed:', e);
  }
}

/* ==================== SWITCH TAB ==================== */
function switchFollowTab(tab) {
  if (!isAdmin() && !isStaff()) {
    toast('Follow-ups is not available for this account.', 'error');
    return;
  }
  if (isStaff() && tab !== 'daily') {
    toast('Staff accounts can use Daily Entry only.', 'error');
    return;
  }
  currentFollowTab = tab;
  const refreshButton = $('followRefreshButton');
  if (refreshButton) refreshButton.style.display = tab === 'daily' ? 'none' : '';
  if (isStaff()) {
    ['followTabPackage', 'followTabLead', 'followTabReport', 'followAddLeadButton',
      'followRefreshButton', 'fkControlSummary', 'fkFilters', 'fkKanban', 'fkList'].forEach(id => {
      const element = $(id);
      if (element) element.style.display = 'none';
    });
    const title = document.querySelector('#page-followups .fk-header-title');
    if (title) title.textContent = 'My Daily Entries';
    const subtitle = $('fkHeaderSub');
    if (subtitle) subtitle.textContent = 'Entries are assigned to your account ID.';
  }
  const pkgTab = $('followTabPackage');
  const leadTab = $('followTabLead');
  const dailyTab = $('followTabDaily');

  if (pkgTab) {
    pkgTab.classList.toggle('btn-secondary', tab === 'package');
    pkgTab.classList.toggle('btn-ghost', tab !== 'package');
  }
  if (leadTab) {
    leadTab.classList.toggle('btn-secondary', tab === 'lead');
    leadTab.classList.toggle('btn-ghost', tab !== 'lead');
  }
  if (dailyTab) {
    dailyTab.classList.toggle('btn-secondary', tab === 'daily');
    dailyTab.classList.toggle('btn-ghost', tab !== 'daily');
  }

  /* Show/hide kanban vs package list */
  const kanban = $('fkKanban');
  const list = $('fkList');
  const filters = $('fkFilters');
  const summary = $('fkControlSummary');
  const daily = $('fkDaily');

  if (tab === 'package') {
    if (kanban) kanban.style.display = 'none';
    if (daily) daily.style.display = 'none';
    if (summary) summary.style.display = 'none';
    if (list) {
      list.style.display = 'block';
      list.innerHTML = '<div style="padding:20px;color:var(--text-3);text-align:center">Loading packages...</div>';
    }
    if (filters) filters.style.display = 'none';
    renderPackageFollowTab();
  } else if (tab === 'daily') {
    if (kanban) kanban.style.display = 'none';
    if (list) list.style.display = 'none';
    if (daily) daily.style.display = 'block';
    if (filters) filters.style.display = 'none';
    if (summary) summary.style.display = 'none';
    renderDailyLeadEntries();
  } else {
    if (kanban) kanban.style.display = followViewMode === 'kanban' ? 'flex' : 'none';
    if (list) list.style.display = followViewMode === 'list' ? 'block' : 'none';
    if (daily) daily.style.display = 'none';
    if (summary) summary.style.display = 'grid';
    if (filters) filters.style.display = 'flex';
    renderFollowups();
  }
}

/* ==================== SWITCH VIEW MODE ==================== */
function switchFollowView(mode) {
  followViewMode = mode;
  document.querySelectorAll('.fk-view-btn').forEach(b => b.classList.remove('act'));
  const btn = mode === 'kanban' ? $('fkViewKanban') : $('fkViewList');
  if (btn) btn.classList.add('act');

  const kanban = $('fkKanban');
  const list = $('fkList');
  if (kanban) kanban.style.display = mode === 'kanban' ? 'flex' : 'none';
  if (list) list.style.display = mode === 'list' ? 'block' : 'none';

  renderFollowups();
}

const DAILY_SOURCE_LABELS = {
  messenger: 'Facebook Messenger',
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  website: 'Website',
  referral: 'Referral',
  cold_call: 'Cold Call',
  walkin: 'Walk-in',
  other: 'Other'
};

function openDailyLeadEntry(editId = null) {
  if (!isAdmin() && !isStaff()) { toast('You do not have permission to create daily entries.', 'error'); return; }
  if (editId && !isAdmin()) { toast('Only an admin can edit daily entries.', 'error'); return; }
  const entry = editId
    ? (STORE.dailyLeadEntries || []).find(item => String(item.id) === String(editId))
    : null;
  if (editId && !entry) return;
  const currentUid = window.firebaseAuth?.currentUser?.uid || '';
  const employee = $('dailyLeadEmployee');
  if (employee) {
    const employeeId = entry ? entry.employeeId || '' : currentUid;
    const teamMember = TEAM_MEMBERS.find(member => String(member.id) === String(employeeId));
    const profile = employeeId ? window.__userProfiles?.[employeeId] : null;
    const employeeName = teamMember?.name || profile?.name || profile?.email || 'Existing employee';
    employee.innerHTML = employeeId
      ? `<option value="${esc(employeeId)}">${esc(employeeName)}</option>`
      : '<option value="">-- Unassigned legacy entry --</option>';
    employee.value = employeeId;
    employee.disabled = true;
    employee.title = entry
      ? 'Employee attribution is locked to the original entry.'
      : 'Employee attribution is automatically set to your account.';
  }
  if (editId) {
    $('dailyLeadTitle').textContent = '✏️ Edit Daily Lead Entry';
    $('dailyLeadEditId').value = entry.id;
    $('dailyLeadDate').value = entry.date || '';
    $('dailyLeadSource').value = entry.source || '';
    $('dailyLeadCampaign').value = entry.campaign || '';
    $('dailyMessenger').value = entry.messenger || 0;
    $('dailyWhatsapp').value = entry.whatsapp || 0;
    $('dailyJunk').value = entry.junk || 0;
    $('dailyReply').value = entry.reply || 0;
    $('dailyEngage').value = entry.engage || 0;
    $('dailyPipeline').value = entry.salesPipeline || 0;
    $('dailySales').value = entry.sales || 0;
    $('dailyGroup').value = entry.group || 0;
    $('dailyLeadNote').value = entry.note || '';
  } else {
    $('dailyLeadTitle').textContent = '📅 Daily Lead Entry';
    $('dailyLeadEditId').value = '';
    $('dailyLeadDate').value = today();
    $('dailyLeadSource').value = '';
    $('dailyLeadCampaign').value = '';
    ['dailyMessenger','dailyWhatsapp','dailyJunk','dailyReply','dailyEngage','dailyPipeline','dailySales','dailyGroup'].forEach(id => setVal(id, '0'));
    $('dailyLeadNote').value = '';
  }
  clearAllErrors();
  openModal('dailyLeadModal');
}

async function saveDailyLeadEntry() {
  if (!isAdmin() && !isStaff()) { toast('You do not have permission to save daily entries.', 'error'); return; }
  const editId = strVal('dailyLeadEditId');
  if (editId && !isAdmin()) {
    toast('Only an admin can edit daily entries.', 'error');
    return;
  }
  const previous = editId
    ? (STORE.dailyLeadEntries || []).find(item => String(item.id) === String(editId))
    : null;
  if (editId && !previous) {
    toast('The daily entry being edited could not be found.', 'error');
    return;
  }
  const currentUid = window.firebaseAuth?.currentUser?.uid || '';
  if (!currentUid) {
    toast('Sign in before saving a daily entry.', 'error');
    return;
  }
  const date = strVal('dailyLeadDate');
  const employeeId = previous ? previous.employeeId || '' : currentUid;
  const source = strVal('dailyLeadSource');
  let err = false;
  if (!date) { setError('dailyLeadDate', 'Date required'); err = true; }
  if (!source) { setError('dailyLeadSource', 'Source required'); err = true; }
  if (err) return;

  const number = id => Math.max(0, parseInt(strVal(id)) || 0);
  const data = {
    id: previous?.id || ('dle_' + Date.now()),
    date,
    employeeId,
    source,
    campaign: strVal('dailyLeadCampaign'),
    messenger: number('dailyMessenger'),
    whatsapp: number('dailyWhatsapp'),
    junk: number('dailyJunk'),
    reply: number('dailyReply'),
    engage: number('dailyEngage'),
    salesPipeline: number('dailyPipeline'),
    sales: number('dailySales'),
    group: number('dailyGroup'),
    note: strVal('dailyLeadNote'),
    createdBy: previous ? previous.createdBy ?? null : currentUid,
    createdAt: previous?.createdAt || Date.now(),
    updatedAt: Date.now()
  };

  showLoading('Saving daily entry...');
  try {
    await dbSave(STORES.dailyLeadEntries, data);
    STORE.dailyLeadEntries = isAdmin()
      ? await dbGetAll(STORES.dailyLeadEntries)
      : await dbGetDailyLeadEntriesForUser(currentUid);
    hideLoading();
    closeModal('dailyLeadModal');
    renderDailyLeadEntries();
    toast(editId ? '✅ Daily entry updated' : '✅ Daily entry saved');
  } catch (e) {
    hideLoading();
    toast('Save failed: ' + e.message, 'error');
  }
}

async function deleteDailyLeadEntry(id) {
  if (!isAdmin()) { toast('Only Owner/Admin can delete entries', 'error'); return; }
  if (!confirm('Delete this daily lead entry?')) return;
  try {
    await dbDelete(STORES.dailyLeadEntries, id);
    STORE.dailyLeadEntries = await dbGetAll(STORES.dailyLeadEntries);
    renderDailyLeadEntries();
    toast('Daily entry deleted', 'warning');
  } catch (e) {
    toast('Delete failed: ' + e.message, 'error');
  }
}

async function refreshDailyLeadEntries() {
  if (!isAdmin() && !isStaff()) return;
  showLoading('Refreshing daily entries...');
  try {
    if (typeof collectionCache !== 'undefined') collectionCache.delete(STORES.dailyLeadEntries);
    STORE.dailyLeadEntries = isAdmin()
      ? await dbGetAll(STORES.dailyLeadEntries)
      : await dbGetDailyLeadEntriesForUser(window.firebaseAuth?.currentUser?.uid);
    renderDailyLeadEntries();
    hideLoading();
    toast('✅ Daily entries refreshed');
  } catch (e) {
    hideLoading();
    const permissionDenied = e.code === 'permission-denied' ||
      /missing or insufficient permissions/i.test(e.message || '');
    toast(permissionDenied
      ? 'Daily entries permission denied. Deploy Firestore rules for project umrah-package-builder, then reload.'
      : 'Refresh failed: ' + e.message, 'error');
  }
}

function renderDailyLeadEntries() {
  const el = $('fkDaily');
  if (!el) return;
  const entries = (STORE.dailyLeadEntries || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));
  const totals = entries.reduce((s, e) => {
    ['messenger','whatsapp','junk','reply','engage','salesPipeline','sales','group'].forEach(k => s[k] += Number(e[k] || 0));
    return s;
  }, { messenger:0, whatsapp:0, junk:0, reply:0, engage:0, salesPipeline:0, sales:0, group:0 });
  const actionHeader = isAdmin() ? '<th>Actions</th>' : '';

  el.innerHTML = `
    <div class="fk-daily-toolbar">
      <div>
        <h3>${isStaff() ? 'My Daily CRM Lead Entries' : 'Daily CRM Lead Entry'}</h3>
        <p>${isStaff() ? 'Your entries are assigned to your account and cannot be reassigned.' : 'Source-wise incoming leads and daily sales activity'}</p>
      </div>
      <div style="display:flex;gap:8px">
        <button class="btn btn-secondary btn-sm" onclick="refreshDailyLeadEntries()">↻ Refresh</button>
        <button class="btn btn-primary btn-sm" onclick="openDailyLeadEntry()">➕ Add Daily Entry</button>
      </div>
    </div>
    <div class="fk-daily-summary">
      ${[
        ['Messenger', totals.messenger, '#3b82f6'],
        ['WhatsApp', totals.whatsapp, '#22c55e'],
        ['Junk', totals.junk, '#64748b'],
        ['Reply', totals.reply, '#8b5cf6'],
        ['Engaged', totals.engage, '#f97316'],
        ['Pipeline', totals.salesPipeline, '#eab308'],
        ['Sales', totals.sales, '#16a34a'],
        ['Groups', totals.group, '#ec4899']
      ].map(([label, value, color]) => `<div class="fk-daily-kpi" style="--daily-color:${color}"><b>${value}</b><span>${label}</span></div>`).join('')}
    </div>
    <div class="fk-daily-table-wrap">
      <table class="fk-daily-table">
        <thead><tr><th>Date</th><th>Employee</th><th>Source</th><th>Messenger</th><th>WhatsApp</th><th>Junk</th><th>Reply</th><th>Engage</th><th>Pipeline</th><th>Sales</th><th>Group</th>${actionHeader}</tr></thead>
        <tbody>${entries.length ? entries.map(e => `
          <tr>
            <td>${esc(formatDailyLeadDate(e.date) || '—')}</td>
            <td><b>${esc(getAssignedName(e.employeeId))}</b></td>
            <td><span class="fk-source-chip">${esc(DAILY_SOURCE_LABELS[e.source] || e.source || '—')}</span></td>
            <td>${Number(e.messenger || 0)}</td><td>${Number(e.whatsapp || 0)}</td><td>${Number(e.junk || 0)}</td>
            <td>${Number(e.reply || 0)}</td><td>${Number(e.engage || 0)}</td><td>${Number(e.salesPipeline || 0)}</td>
            <td><b style="color:var(--green)">${Number(e.sales || 0)}</b></td><td>${Number(e.group || 0)}</td>
            ${isAdmin() ? `<td><button class="fk-mini-btn blue" onclick="openDailyLeadEntry('${esc(String(e.id))}')">✏️</button><button class="fk-mini-btn danger" onclick="deleteDailyLeadEntry('${esc(String(e.id))}')">🗑️</button></td>` : ''}
          </tr>`).join('') : `<tr><td colspan="${isAdmin() ? 12 : 11}" class="fk-daily-empty">No daily entries yet</td></tr>`}</tbody>
      </table>
    </div>`;
}

function formatDailyLeadDate(value) {
  const raw = String(value || '');
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : raw;
}

function openLeadReport() {
  if (!isAdmin()) { toast('Owner/Admin report access only', 'error'); return; }
  const employeeOptions = '<option value="all">All Employees</option>' +
    TEAM_MEMBERS.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
  const sourceOptions = '<option value="all">All Sources</option>' +
    Object.entries(DAILY_SOURCE_LABELS).map(([key, label]) => `<option value="${key}">${esc(label)}</option>`).join('');
  const html = `
    <div class="modal-bg act" id="leadReportModal" style="z-index:10000">
      <div class="modal" style="max-width:1100px">
        <div class="modal-head"><h2>📊 Daily CRM & Sales Report</h2><button class="close-btn" onclick="this.closest('.modal-bg').remove()">✕</button></div>
        <div class="modal-body">
          <div class="fk-report-filterbar">
            <input type="date" id="leadReportFrom" class="fk-filter-select" title="From date">
            <input type="date" id="leadReportTo" class="fk-filter-select" title="To date">
            <select id="leadReportEmployee" class="fk-filter-select">${employeeOptions}</select>
            <select id="leadReportSource" class="fk-filter-select">${sourceOptions}</select>
            <button class="btn btn-primary btn-sm" onclick="renderLeadReport()">🔍 Generate</button>
            <button class="btn btn-secondary btn-sm" onclick="exportLeadReportExcel()">⬇️ Export Excel</button>
          </div>
          <div id="leadReportContent"></div>
        </div>
        <div class="modal-foot"><div></div><div class="right-actions"><button class="btn btn-secondary" onclick="this.closest('.modal-bg').remove()">Close</button></div></div>
      </div>
    </div>`;
  document.getElementById('modalsContainer').insertAdjacentHTML('beforeend', html);
  renderLeadReport();
}

function getFilteredDailyLeadReportEntries() {
  let entries = (STORE.dailyLeadEntries || []).slice();
  const from = $('leadReportFrom')?.value || '';
  const to = $('leadReportTo')?.value || '';
  const employee = $('leadReportEmployee')?.value || 'all';
  const source = $('leadReportSource')?.value || 'all';
  if (from) entries = entries.filter(e => (e.date || '') >= from);
  if (to) entries = entries.filter(e => (e.date || '') <= to);
  if (employee !== 'all') entries = entries.filter(e => String(e.employeeId) === String(employee));
  if (source !== 'all') entries = entries.filter(e => e.source === source);
  return entries;
}

function renderLeadReport() {
  const el = $('leadReportContent');
  if (!el) return;
  const entries = getFilteredDailyLeadReportEntries();
  const sourceRows = getLeadReportSourceRows(entries);
  const totals = entries.reduce((s, e) => {
    s.messenger += Number(e.messenger || 0); s.whatsapp += Number(e.whatsapp || 0);
    s.junk += Number(e.junk || 0); s.reply += Number(e.reply || 0); s.engage += Number(e.engage || 0);
    s.pipeline += Number(e.salesPipeline || 0); s.sales += Number(e.sales || 0); s.group += Number(e.group || 0);
    return s;
  }, { messenger:0, whatsapp:0, junk:0, reply:0, engage:0, pipeline:0, sales:0, group:0 });

  const staffMap = {};
  entries.forEach(e => {
    const name = getAssignedName(e.employeeId);
    if (!staffMap[name]) staffMap[name] = { name, entries:0, leads:0, reply:0, engage:0, pipeline:0, sales:0 };
    staffMap[name].entries++;
    staffMap[name].leads += Number(e.messenger || 0) + Number(e.whatsapp || 0);
    staffMap[name].reply += Number(e.reply || 0);
    staffMap[name].engage += Number(e.engage || 0);
    staffMap[name].pipeline += Number(e.salesPipeline || 0);
    staffMap[name].sales += Number(e.sales || 0);
  });
  const staffRows = Object.values(staffMap).sort((a, b) => b.sales - a.sales);

  el.innerHTML = `
    <div class="fk-report-kpis">
      ${[['Incoming', totals.messenger + totals.whatsapp, 'var(--primary)'], ['Messenger', totals.messenger, '#3b82f6'], ['WhatsApp', totals.whatsapp, '#22c55e'], ['Replies', totals.reply, '#8b5cf6'], ['Engaged', totals.engage, '#f97316'], ['Pipeline', totals.pipeline, '#eab308'], ['Sales Won', totals.sales, '#16a34a']].map(([label, value, color]) => `<div class="fk-report-kpi" style="--report-color:${color}"><b>${value}</b><span>${label}</span></div>`).join('')}
    </div>
    <div class="fk-report-grid">
      <section><h3>Employee Performance</h3><div class="fk-report-table-wrap"><table><thead><tr><th>Employee</th><th>Days</th><th>Leads</th><th>Replies</th><th>Engaged</th><th>Pipeline</th><th>Sales</th></tr></thead><tbody>${staffRows.length ? staffRows.map(r => `<tr><td><b>${esc(r.name)}</b></td><td>${r.entries}</td><td>${r.leads}</td><td>${r.reply}</td><td>${r.engage}</td><td>${r.pipeline}</td><td><b style="color:var(--green)">${r.sales}</b></td></tr>`).join('') : '<tr><td colspan="7">No report data</td></tr>'}</tbody></table></div></section>
      <section><h3>Source Breakdown</h3><div class="fk-source-report">${sourceRows.map(row =>
        `<div><span>${esc(row.source)}</span><b>${row.messenger} Messenger · ${row.whatsapp} WhatsApp · ${row.sales} sales</b></div>`
      ).join('') || '<div><span>No source data</span></div>'}</div></section>
    </div>`;
}

function getLeadReportSourceRows(entries) {
  const sources = new Map();
  entries.forEach(entry => {
    const key = entry.source || 'unknown';
    if (!sources.has(key)) {
      sources.set(key, {
        source: DAILY_SOURCE_LABELS[key] || (key === 'unknown' ? 'Unspecified' : key),
        messenger: 0,
        whatsapp: 0,
        total: 0,
        salesPipeline: 0,
        sales: 0,
        entries: 0
      });
    }
    const row = sources.get(key);
    row.messenger += Number(entry.messenger || 0);
    row.whatsapp += Number(entry.whatsapp || 0);
    row.total += Number(entry.messenger || 0) + Number(entry.whatsapp || 0);
    row.salesPipeline += Number(entry.salesPipeline || 0);
    row.sales += Number(entry.sales || 0);
    row.entries++;
  });
  return [...sources.values()].sort((a, b) => a.source.localeCompare(b.source));
}

function formatLeadReportExportDate(value) {
  const raw = String(value || '');
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return raw;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${match[3]} ${months[Number(match[2]) - 1] || match[2]} ${match[1]}`;
}

async function exportLeadReportExcel() {
  const entries = getFilteredDailyLeadReportEntries();
  if (!entries.length) {
    toast('No report data to export', 'warning');
    return;
  }

  showLoading('Preparing Excel export...');
  try {
    const xlsx = await loadExternalLibrary('XLSX');
    const sourceRows = getLeadReportSourceRows(entries);
    const sourceTotals = sourceRows.reduce((totals, row) => {
      totals.messenger += row.messenger;
      totals.whatsapp += row.whatsapp;
      totals.total += row.total;
      totals.salesPipeline += row.salesPipeline;
      totals.sales += row.sales;
      totals.entries += row.entries;
      return totals;
    }, { messenger: 0, whatsapp: 0, total: 0, salesPipeline: 0, sales: 0, entries: 0 });
    const sourceSummary = [
      {
        Source: 'ALL SOURCES',
        Messenger: sourceTotals.messenger,
        WhatsApp: sourceTotals.whatsapp,
        'Total Incoming': sourceTotals.total,
        'Sales Pipeline': sourceTotals.salesPipeline,
        Sales: sourceTotals.sales,
        'Daily Entries': sourceTotals.entries
      },
      ...sourceRows.map(row => ({
        Source: row.source,
        Messenger: row.messenger,
        WhatsApp: row.whatsapp,
        'Total Incoming': row.total,
        'Sales Pipeline': row.salesPipeline,
        Sales: row.sales,
        'Daily Entries': row.entries
      }))
    ];
    const rows = entries.map(e => ({
      Date: formatLeadReportExportDate(e.date),
      Employee: getAssignedName(e.employeeId),
      Source: DAILY_SOURCE_LABELS[e.source] || e.source || '',
      Campaign: e.campaign || '',
      Messenger: Number(e.messenger || 0),
      WhatsApp: Number(e.whatsapp || 0),
      Junk: Number(e.junk || 0),
      Reply: Number(e.reply || 0),
      Engage: Number(e.engage || 0),
      'Sales Pipeline': Number(e.salesPipeline || 0),
      Sales: Number(e.sales || 0),
      Groups: Number(e.group || 0),
      Note: e.note || ''
    }));
    const ws = xlsx.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 16 }, { wch: 24 }, { wch: 18 }, { wch: 24 },
      { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 10 },
      { wch: 10 }, { wch: 16 }, { wch: 10 }, { wch: 10 },
      { wch: 48 }
    ];
    if (ws['!ref']) ws['!autofilter'] = { ref: ws['!ref'] };

    const summarySheet = xlsx.utils.json_to_sheet(sourceSummary);
    summarySheet['!cols'] = [
      { wch: 24 }, { wch: 14 }, { wch: 14 }, { wch: 16 },
      { wch: 16 }, { wch: 12 }, { wch: 14 }
    ];
    if (summarySheet['!ref']) summarySheet['!autofilter'] = { ref: summarySheet['!ref'] };

    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, summarySheet, 'Source Summary');
    xlsx.utils.book_append_sheet(wb, ws, 'Daily CRM Report');
    const filename = `daily-crm-report-${today()}.xlsx`;
    xlsx.writeFile(wb, filename);
    toast('📥 Report exported: ' + filename, 'success');
  } catch (error) {
    console.error(error);
    toast('Export failed: ' + error.message, 'error');
  } finally {
    hideLoading();
  }
}

function getFollowupExportMonthKey(value) {
  if (value == null || value === '') return '';
  if (typeof value === 'string') {
    const datePrefix = value.match(/^(\d{4}-\d{2})/);
    if (datePrefix) return datePrefix[1];
  }

  let date;
  if (typeof value.toDate === 'function') {
    date = value.toDate();
  } else if (typeof value.seconds === 'number') {
    date = new Date(value.seconds * 1000);
  } else {
    const numericValue = Number(value);
    date = new Date(typeof value === 'number' && numericValue < 1e12 ? numericValue * 1000 : value);
  }
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function formatFollowupExportDate(value, includeTime = false) {
  if (value == null || value === '') return '';
  let date;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value.toDate === 'function') {
    date = value.toDate();
  } else if (typeof value.seconds === 'number') {
    date = new Date(value.seconds * 1000);
  } else if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    date = new Date(year, month - 1, day);
  } else {
    const numericValue = Number(value);
    date = new Date(typeof value === 'number' && numericValue < 1e12 ? numericValue * 1000 : value);
  }
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return String(value);

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const formatted = `${String(date.getDate()).padStart(2, '0')} ${months[date.getMonth()]} ${date.getFullYear()}`;
  if (!includeTime) return formatted;
  return `${formatted} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function getFollowupExportFieldLabel(key) {
  const labels = {
    id: 'Lead ID',
    type: 'Lead Type',
    name: 'Lead Name',
    phone: 'Phone',
    email: 'Email',
    date: 'Lead Date',
    nextDate: 'Next Follow-up',
    time: 'Follow-up Time',
    priority: 'Priority',
    status: 'Status',
    assignedTo: 'Assigned User ID',
    source: 'Source',
    serviceInterest: 'Service Interest',
    packageInterest: 'Package Interest',
    campaign: 'Campaign',
    travelRequirements: 'Travel Requirements',
    nextAction: 'Next Action',
    estimatedValue: 'Estimated Value',
    tags: 'Tags',
    lostReason: 'Lost Reason',
    subject: 'Subject',
    notes: 'Notes',
    completed: 'Completed',
    createdAt: 'Created At',
    updatedAt: 'Updated At',
    createdBy: 'Created By User ID'
  };
  return labels[key] || key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, char => char.toUpperCase());
}

function formatFollowupExportValue(key, value) {
  if (value == null) return '';
  if (['date', 'nextDate'].includes(key)) return formatFollowupExportDate(value);
  if (['createdAt', 'updatedAt'].includes(key)) return formatFollowupExportDate(value, true);
  if (key === 'status') return LEAD_STATUSES[normalizeLeadStatus(value)]?.label || String(value);
  if (key === 'priority') return String(value).charAt(0).toUpperCase() + String(value).slice(1);
  if (key === 'source') {
    const source = LEAD_SOURCES.find(item => item.id === value);
    return source ? source.label.replace(/^[^\w]+/, '').trim() : String(value);
  }
  if (key === 'assignedTo') {
    return String(value);
  }
  if (key === 'completed') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) {
    return value.every(item => item == null || ['string', 'number', 'boolean'].includes(typeof item))
      ? value.filter(item => item != null).join(', ')
      : JSON.stringify(value);
  }
  if (typeof value === 'object') return JSON.stringify(value);
  return value;
}

function createFollowupExportSheet(xlsx, rows) {
  const headers = [...new Set(rows.flatMap(row => Object.keys(row || {})))];
  const sheet = xlsx.utils.json_to_sheet(rows, { header: headers });
  sheet['!cols'] = headers.map(header => {
    const maxLength = rows.reduce((max, row) => {
      const value = row[header] == null ? '' : String(row[header]);
      return Math.max(max, value.split(/\r?\n/, 1)[0].length);
    }, header.length);
    return { wch: Math.min(52, Math.max(12, maxLength + 2)) };
  });
  if (sheet['!ref']) {
    sheet['!autofilter'] = { ref: sheet['!ref'] };
    sheet['!rows'] = [{ hpt: 24 }];
  }
  return sheet;
}

async function exportMonthlyFollowupLeadsExcel() {
  if (!isAdmin()) {
    toast('Follow-ups is available to Owner/Admin only', 'error');
    return;
  }

  const month = $('followExportMonth')?.value || '';
  if (!/^\d{4}-\d{2}$/.test(month)) {
    toast('Select a month to export', 'error');
    return;
  }

  const leads = (STORE.followups || []).filter(lead => {
    const leadMonth = getFollowupExportMonthKey(lead.createdAt) || getFollowupExportMonthKey(lead.date);
    return leadMonth === month;
  });
  if (!leads.length) {
    toast(`No follow-up leads found for ${month}`, 'warning');
    return;
  }

  showLoading('Preparing Excel export...');
  try {
    const xlsx = await loadExternalLibrary('XLSX');
    const preferredHeaders = [
      'id', 'type', 'name', 'phone', 'email', 'date', 'nextDate', 'time', 'priority', 'status',
      'assignedTo', 'source', 'serviceInterest', 'packageInterest', 'campaign', 'travelRequirements',
      'nextAction', 'estimatedValue', 'tags', 'lostReason', 'subject', 'notes', 'completed',
      'createdAt', 'updatedAt', 'createdBy'
    ];
    const allKeys = new Set(leads.flatMap(lead => Object.keys(lead || {})));
    const detailHeaders = [
      ...preferredHeaders.filter(key => allKeys.has(key)),
      ...[...allKeys].filter(key => !preferredHeaders.includes(key) && !['activities', 'auditTrail'].includes(key)).sort()
    ];
    const toLeadRow = (lead, keys, includeHistoryCounts = false) => {
      const row = {};
      keys.forEach(key => {
        if (key === 'assignedTo') {
          const member = TEAM_MEMBERS.find(item => String(item.id) === String(lead.assignedTo));
          row['Assigned Member'] = member?.name || '';
        }
        row[getFollowupExportFieldLabel(key)] = formatFollowupExportValue(key, lead[key]);
      });
      if (includeHistoryCounts) {
        row['Activity Count'] = Array.isArray(lead.activities) ? lead.activities.length : 0;
        row['Audit Event Count'] = Array.isArray(lead.auditTrail) ? lead.auditTrail.length : 0;
      }
      return row;
    };
    const directoryRows = leads.map(lead => ({
      'Lead ID': formatFollowupExportValue('id', lead.id),
      'Lead Name': lead.name || '',
      Phone: lead.phone || '',
      Status: formatFollowupExportValue('status', lead.status),
      Priority: formatFollowupExportValue('priority', lead.priority),
      'Assigned Member': TEAM_MEMBERS.find(item => String(item.id) === String(lead.assignedTo))?.name || '',
      Source: formatFollowupExportValue('source', lead.source),
      'Lead Date': formatFollowupExportValue('date', lead.date),
      'Next Follow-up': formatFollowupExportValue('nextDate', lead.nextDate),
      'Follow-up Time': lead.time || '',
      'Service Interest': formatFollowupExportValue('serviceInterest', lead.serviceInterest),
      'Estimated Value': formatFollowupExportValue('estimatedValue', lead.estimatedValue),
      'Next Action': lead.nextAction || ''
    }));
    const leadRows = leads.map(lead => toLeadRow(lead, detailHeaders, true));

    const activityRows = leads.flatMap(lead => (Array.isArray(lead.activities) ? lead.activities : []).map(activity => ({
      'Lead ID': lead.id ?? '',
      'Lead Name': lead.name || '',
      Phone: lead.phone || '',
      ...Object.fromEntries(Object.entries(activity).map(([key, value]) => [
        key === 'id' ? 'Activity ID' : getFollowupExportFieldLabel(key),
        formatFollowupExportValue(key, value)
      ]))
    })));
    const auditRows = leads.flatMap(lead => (Array.isArray(lead.auditTrail) ? lead.auditTrail : []).map(event => ({
      'Lead ID': lead.id ?? '',
      'Lead Name': lead.name || '',
      Phone: lead.phone || '',
      ...Object.fromEntries(Object.entries(event).map(([key, value]) => [
        key === 'id' ? 'Audit Event ID' : getFollowupExportFieldLabel(key),
        formatFollowupExportValue(key, value)
      ]))
    })));

    const monthDate = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1);
    const monthLabel = `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][monthDate.getMonth()]} ${monthDate.getFullYear()}`;
    const summaryRows = [
      ['MONTHLY FOLLOW-UP LEADS EXPORT', '', ''],
      ['Selected month / নির্বাচিত মাস', monthLabel],
      ['Exported on / রপ্তানির তারিখ', formatFollowupExportDate(new Date(), true)],
      ['Total leads / মোট লিড', leads.length],
      ['Month rule / মাস নির্ধারণ', 'Created At; if missing, Lead Date'],
      [],
      ['STATUS BREAKDOWN / স্ট্যাটাস', '', '']
    ];
    const mergedSummaryRows = [0, 6, summaryRows.length + Object.keys(LEAD_STATUSES).length + 2];
    summaryRows.push(['Status', 'Lead count']);
    Object.entries(LEAD_STATUSES).forEach(([status, config]) => {
      summaryRows.push([config.label, leads.filter(lead => normalizeLeadStatus(lead.status) === status).length]);
    });
    summaryRows.push([], ['WORKBOOK GUIDE / শিটের নির্দেশনা', '', ''], ['Sheet', 'Contents']);
    const guideRows = [
      ['Lead Directory', 'Quick contact/follow-up list / দ্রুত contact ও follow-up দেখুন'],
      ['Lead Details', 'All saved fields, notes and tags / সব lead তথ্য, note ও tag'],
      ['Activities', 'Call, WhatsApp and note history / যোগাযোগের history'],
      ['Audit Trail', 'Status and assignment changes / status ও assignment পরিবর্তন']
    ];
    summaryRows.push(...guideRows);
    const summarySheet = xlsx.utils.aoa_to_sheet(summaryRows);
    summarySheet['!cols'] = [{ wch: 32 }, { wch: 30 }, { wch: 72 }];
    summarySheet['!merges'] = mergedSummaryRows.map(row => ({
      s: { r: row, c: 0 },
      e: { r: row, c: 2 }
    }));
    summarySheet['!rows'] = summaryRows.map((row, index) => ({
      hpt: index === 0 ? 30 : mergedSummaryRows.includes(index) ? 24 : row.length ? 20 : 8
    }));

    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, summarySheet, 'Summary');
    xlsx.utils.book_append_sheet(workbook, createFollowupExportSheet(xlsx, directoryRows), 'Lead Directory');
    xlsx.utils.book_append_sheet(workbook, createFollowupExportSheet(xlsx, leadRows), 'Lead Details');
    if (activityRows.length) {
      xlsx.utils.book_append_sheet(workbook, createFollowupExportSheet(xlsx, activityRows), 'Activities');
    }
    if (auditRows.length) {
      xlsx.utils.book_append_sheet(workbook, createFollowupExportSheet(xlsx, auditRows), 'Audit Trail');
    }

    const filename = `follow-up-leads-${month}.xlsx`;
    xlsx.writeFile(workbook, filename);
    toast(`📥 Exported ${leads.length} leads for ${monthLabel}`, 'success');
  } catch (error) {
    console.error(error);
    toast('Export failed: ' + error.message, 'error');
  } finally {
    hideLoading();
  }
}

/* ==================== OPEN FOLLOW SETUP ==================== */
function openFollowSetup(editId = null, presetStatus = null) {
  const teamSelect = $('followAssigned');
  if (teamSelect) {
    teamSelect.innerHTML = '<option value="">-- Select Member --</option>' +
      TEAM_MEMBERS.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
  }

  const statusSelect = $('followStatus');
  if (statusSelect) {
    statusSelect.innerHTML = Object.entries(LEAD_STATUSES).map(([key, cfg]) =>
      `<option value="${key}">${cfg.icon} ${cfg.label}</option>`
    ).join('');
  }

  const sourceSelect = $('followSource');
  if (sourceSelect) {
    sourceSelect.innerHTML = '<option value="">-- Select Source --</option>' +
      LEAD_SOURCES.map(s => `<option value="${s.id}">${esc(s.label)}</option>`).join('');
  }

  const lostSelect = $('followLostReason');
  if (lostSelect) {
    lostSelect.innerHTML = '<option value="">-- Not Lost --</option>' +
      LOST_REASONS.map(r => `<option value="${esc(r)}">${esc(r)}</option>`).join('');
  }

  if (editId) {
    const f = STORE.followups.find(x => x.id === editId);
    if (f) {
      $('followModalTitle').textContent = '✏️ Edit Follow-up';
      $('followEditId').value = editId;
      $('followType').value = f.type || 'lead';
      $('followName').value = f.name || '';
      $('followPhone').value = f.phone || '';
      $('followEmail').value = f.email || '';
      $('followDate').value = f.date || '';
      $('followNextDate').value = f.nextDate || '';
      $('followTime').value = f.time || '';
      $('followPriority').value = ({ high: 'hot', medium: 'warm', low: 'cold' }[f.priority] || f.priority || 'warm');
      $('followStatus').value = normalizeLeadStatus(f.status);
      $('followSubject').value = f.subject || '';
      $('followNotes').value = f.notes || '';
      $('followEstValue').value = f.estimatedValue || '';
      $('followService').value = f.serviceInterest || '';
      $('followPackageInterest').value = f.packageInterest || '';
      $('followCampaign').value = f.campaign || '';
      $('followNextAction').value = f.nextAction || '';
      $('followRequirements').value = f.travelRequirements || '';

      if ($('followAssigned')) $('followAssigned').value = hasEligibleLeadOwner(f) ? f.assignedTo : (autoAssignLead() || '');
      if ($('followSource')) $('followSource').value = f.source || '';
      if ($('followLostReason')) $('followLostReason').value = f.lostReason || '';
      if ($('followTags')) $('followTags').value = (f.tags || []).join(', ');
    }
  } else {
    $('followModalTitle').textContent = '🔔 Add Follow-up';
    $('followEditId').value = '';
    ['followName', 'followPhone', 'followEmail', 'followSubject', 'followNotes', 'followTime',
     'followNextDate', 'followEstValue', 'followTags', 'followPackageInterest', 'followCampaign',
     'followNextAction', 'followRequirements'].forEach(id => setVal(id, ''));
    setVal('followType', 'lead');
    setVal('followDate', today());
    setVal('followPriority', 'warm');
    setVal('followStatus', presetStatus || 'new');
    setVal('followService', '');
    if ($('followAssigned')) $('followAssigned').value = autoAssignLead() || '';
    if ($('followSource')) $('followSource').value = '';
    if ($('followLostReason')) $('followLostReason').value = '';
  }
  clearAllErrors();
  openModal('followSetupModal');
}

/* ==================== SAVE FOLLOW ==================== */
async function saveFollowSetup() {
  clearAllErrors();
  const name = strVal('followName');
  const phone = strVal('followPhone');
  const date = strVal('followDate');
  const editId = strVal('followEditId');
  const status = normalizeLeadStatus(strVal('followStatus', 'new'));
  const openLead = !['won', 'lost', 'hold'].includes(status);
  const nextDate = strVal('followNextDate');
  const nextTime = strVal('followTime');
  const nextAction = strVal('followNextAction');
  let assignedTo = strVal('followAssigned');

  let err = false;
  if (!name) { setError('followName', 'Name required'); err = true; }
  if (!phone) { setError('followPhone', 'Phone required'); err = true; }
  if (!date) { setError('followDate', 'Date required'); err = true; }
  if (!assignedTo) { setError('followAssigned', 'Assigned member required'); err = true; }
  if (openLead && !nextDate) { setError('followNextDate', 'Next deadline required'); err = true; }
  if (openLead && !nextTime) { setError('followTime', 'Next action time required'); err = true; }
  if (openLead && !nextAction) { setError('followNextAction', 'Next action required'); err = true; }
  if (status === 'lost' && !strVal('followLostReason')) { setError('followLostReason', 'Lost reason required'); err = true; }
  if (err) { toast('Fill required fields', 'error'); return; }

  if (!assignedTo) assignedTo = autoAssignLead();

  if (!editId) {
    const dup = STORE.followups.find(f =>
      f.phone && f.phone === phone && !f.completed
    );
    if (dup) {
      if (!confirm(`⚠️ Same phone already exists:\n\n👤 ${dup.name}\n📞 ${dup.phone}\n\nCreate anyway?`)) {
        return;
      }
    }
  }

  showLoading('Saving...');
  try {
    const existing = editId ? STORE.followups.find(x => x.id === parseInt(editId)) : null;
    const old = existing || null;
    const ownershipChanged = old && String(old.assignedTo || '') !== String(assignedTo || '');
    const statusChanged = old && normalizeLeadStatus(old.status) !== status;
    const audit = (old?.auditTrail || []).slice();
    if (ownershipChanged) audit.push({
      id: 'audit_' + Date.now(),
      type: 'ownership',
      from: old.assignedTo || '',
      to: assignedTo,
      by: window.firebaseAuth?.currentUser?.uid || null,
      createdAt: Date.now()
    });
    if (statusChanged) audit.push({
      id: 'audit_status_' + Date.now(),
      type: 'status',
      from: normalizeLeadStatus(old.status),
      to: status,
      by: window.firebaseAuth?.currentUser?.uid || null,
      createdAt: Date.now()
    });

    const data = {
      id: editId ? parseInt(editId) : Date.now(),
      type: strVal('followType', 'lead'),
      name,
      phone,
      email: strVal('followEmail'),
      date,
      nextDate,
      time: nextTime,
      priority: strVal('followPriority', 'warm'),
      status,
      assignedTo,
      source: strVal('followSource'),
      serviceInterest: strVal('followService'),
      packageInterest: strVal('followPackageInterest'),
      campaign: strVal('followCampaign'),
      travelRequirements: strVal('followRequirements'),
      nextAction,
      estimatedValue: parseFloat(strVal('followEstValue')) || 0,
      tags: strVal('followTags').split(',').map(s => s.trim()).filter(Boolean),
      lostReason: status === 'lost' ? strVal('followLostReason') : '',
      subject: strVal('followSubject'),
      notes: strVal('followNotes'),
      completed: ['won', 'lost', 'hold'].includes(status),
      activities: old?.activities || [],
      auditTrail: audit,
      createdAt: existing?.createdAt || Date.now(),
      updatedAt: Date.now(),
      createdBy: existing?.createdBy || window.firebaseAuth?.currentUser?.uid || null
    };

    await dbSave(STORES.followups, data);
    if (typeof recordAuditEvent === 'function') {
      recordAuditEvent(existing ? 'followup_updated' : 'followup_created', 'followup', data.id,
        `${existing ? 'Updated' : 'Created'} follow-up for ${name} · ${status}`);
    }
    STORE.followups = await dbGetAll(STORES.followups);
    hideLoading();
    closeModal('followSetupModal');
    renderFollowups();
    updateSidebarBadges();

    if (typeof addNotification === 'function' && !editId) {
      addNotification({
        type: 'lead_created',
        icon: '👤',
        message: `👤 New lead: <b>${esc(name)}</b>${data.assignedTo ? ' → ' + esc(getAssignedName(data.assignedTo)) : ''}`,
        link: 'followups'
      });
    }

    toast(editId ? '✅ Follow-up updated' : '✅ Follow-up saved');
  } catch (e) {
    hideLoading();
    toast('Save failed: ' + e.message, 'error');
  }
}

/* ==================== HELPERS ==================== */
function getAssignedName(uid) {
  if (!uid) return 'Assignment required';
  const m = TEAM_MEMBERS.find(x => String(x.id) === String(uid));
  const profile = window.__userProfiles?.[uid];
  if (String(profile?.role || '').toLowerCase() === 'accountant') return 'Assignment required';
  return m?.name || profile?.name || profile?.email || 'Assignment required';
}

function getAssignedPhoto(uid) {
  if (!uid) return '';
  const m = TEAM_MEMBERS.find(x => String(x.id) === String(uid));
  return m?.photo || '';
}

/* ==================== DELETE ==================== */
function deleteFollowup(id) {
  const f = STORE.followups.find(x => x.id === id);
  if (!f) return;
  confirmDelete(`Delete follow-up for "${f.name}"?`, async () => {
    STORE.followups = STORE.followups.filter(x => x.id !== id);
    await dbDelete(STORES.followups, id);
    STORE.followups = await dbGetAll(STORES.followups);
    followBulkSelected.delete(id);
    renderFollowups();
    updateSidebarBadges();
    toast('Follow-up deleted', 'warning');
  });
}

/* ==================== STATUS UPDATE ==================== */
async function updateFollowStatus(id, newStatus) {
  const f = STORE.followups.find(x => x.id === id);
  if (!f) return;
  if (newStatus === 'lost' && !f.lostReason) {
    const reason = prompt('Lost reason is mandatory. Enter the reason:');
    if (!reason?.trim()) return;
    f.lostReason = reason.trim();
  }
  const previousStatus = normalizeLeadStatus(f.status);
  f.status = newStatus;
  if (['won', 'lost', 'hold'].includes(newStatus)) f.completed = true;
  else f.completed = false;
  f.updatedAt = Date.now();
  if (previousStatus !== newStatus) {
    const user = window.firebaseAuth?.currentUser;
    f.auditTrail = (f.auditTrail || []).concat({
      id: 'audit_status_' + Date.now(),
      type: 'status',
      from: previousStatus,
      to: newStatus,
      by: user?.uid || null,
      byName: user?.displayName || user?.email?.split('@')[0] || '',
      createdAt: Date.now()
    });
  }
  await dbSave(STORES.followups, f);
  STORE.followups = await dbGetAll(STORES.followups);
  renderFollowups();
  updateSidebarBadges();
  toast(`✅ ${LEAD_STATUSES[newStatus]?.label || newStatus}`, 'success');
}

/* ==================== LEAD DETAIL / CONTROL ROOM ==================== */
function openLeadDetail(followupId) {
  const f = STORE.followups.find(x => x.id === followupId);
  if (!f) return;
  const status = LEAD_STATUSES[normalizeLeadStatus(f.status)] || LEAD_STATUSES.new;
  const activities = (f.activities || []).slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const audit = (f.auditTrail || []).slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const phone = String(f.phone || '').replace(/\D/g, '');
  const matchingPackages = (STORE.packages || []).filter(p =>
    String(p.customerId || '') === String(f.customerId || '') ||
    String(p.customerPhone || '').replace(/\D/g,'') === phone
  );

  const activityHtml = activities.length ? activities.map(a => `
    <div class="fk-detail-history-row">
      <div><b>${esc(a.type || 'activity')}</b><span class="fk-source-badge ${a.verification && a.verification !== 'manual' ? 'system' : 'manual'}">${a.verification === 'system_verified' ? 'Legacy system event' : a.verification === 'system_initiated' ? 'System initiated' : 'Manual'}</span></div>
      <div>${esc(a.note || '—')}</div>
      <small>${esc(a.date || '')} · ${esc(a.byName || 'Unknown')}</small>
    </div>`).join('') : '<div class="fk-detail-empty">No interaction history</div>';

  const packageHtml = matchingPackages.length ? matchingPackages.map(p => `
    <div class="fk-detail-history-row">
      <div><b>${esc(p.name || p.refNo || 'Package')}</b></div>
      <div>${esc(p.status || 'Draft')} · ${fmt(p.grandTotal)}</div>
      <small>Profit: ${fmt(p.actualProfit || 0)} · Ref: ${esc(p.refNo || '—')}</small>
    </div>`).join('') : '<div class="fk-detail-empty">No quotation or booking linked</div>';

  const auditHtml = audit.length ? audit.map(a => `
    <div class="fk-detail-history-row">
      <div><b>${esc(a.type === 'ownership' ? 'Owner changed' : 'Status changed')}</b></div>
      <div>${esc(a.from || '—')} → ${esc(a.to || '—')}</div>
      <small>${new Date(a.createdAt || Date.now()).toLocaleString()}</small>
    </div>`).join('') : '<div class="fk-detail-empty">No ownership or status changes</div>';

  const html = `
    <div class="modal-bg act" id="leadDetailModal" style="z-index:10000">
      <div class="modal" style="max-width:920px">
        <div class="modal-head">
          <h2>🎯 ${esc(f.name)} — Lead Details</h2>
          <button class="close-btn" onclick="this.closest('.modal-bg').remove()">✕</button>
        </div>
        <div class="modal-body">
          <div class="fk-detail-summary">
            <div><span>Status</span><b style="color:${status.color}">${status.icon} ${status.label}</b></div>
            <div><span>Owner</span><b>${esc(getAssignedName(f.assignedTo))}</b></div>
            <div><span>Next Deadline</span><b class="${isFollowupOverdue(f) ? 'fk-overdue-text' : ''}">${esc(f.nextDate || f.date || '—')} ${esc(f.time || '')}</b></div>
            <div><span>Next Action</span><b>${esc(f.nextAction || 'Not set')}</b></div>
          </div>
          <div class="fk-detail-grid">
            <section>
              <h3>Customer & Travel Requirements</h3>
              <p><b>Phone:</b> ${esc(f.phone || '—')} · <b>Email:</b> ${esc(f.email || '—')}</p>
              <p><b>Service:</b> ${esc(f.serviceInterest || '—')} · <b>Package:</b> ${esc(f.packageInterest || '—')}</p>
              <p><b>Campaign:</b> ${esc(f.campaign || '—')} · <b>Source:</b> ${esc(f.source || '—')}</p>
              <p><b>Requirements:</b> ${esc(f.travelRequirements || 'Not recorded')}</p>
              <p><b>Latest Note:</b> ${esc(f.notes || '—')}</p>
              ${f.status === 'lost' ? `<p><b>Lost Reason:</b> ${esc(f.lostReason || '—')}</p>` : ''}
            </section>
            <section>
              <h3>Quotation & Booking History</h3>
              ${packageHtml}
            </section>
            <section>
              <h3>Interaction History</h3>
              ${activityHtml}
            </section>
            <section>
              <h3>Follow-up & Ownership Audit</h3>
              ${auditHtml}
            </section>
          </div>
        </div>
        <div class="modal-foot">
          <div></div>
          <div class="right-actions">
            <button class="btn btn-secondary" onclick="this.closest('.modal-bg').remove()">Close</button>
            <button class="btn btn-secondary" onclick="openActivityLog(${f.id})">📋 Log Activity</button>
            <button class="btn btn-primary" onclick="this.closest('.modal-bg').remove();openFollowSetup(${f.id})">✏️ Edit Lead</button>
          </div>
        </div>
      </div>
    </div>`;
  document.getElementById('modalsContainer').insertAdjacentHTML('beforeend', html);
}

/* ==================== ACTIVITY LOG ==================== */
function openActivityLog(followupId) {
  const f = STORE.followups.find(x => x.id === followupId);
  if (!f) return;
  currentFollowupActivityId = followupId;

  const activities = (f.activities || []).slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const typeIcons = { call: '📞', whatsapp: '💬', meeting: '🤝', email: '✉️', note: '📝', other: '📌' };

  const listHtml = activities.length
    ? activities.map(a => `
        <div style="padding:12px 14px;background:var(--bg-2);border-radius:10px;margin-bottom:8px;border-left:3px solid ${a.type === 'call' ? 'var(--blue)' : a.type === 'whatsapp' ? 'var(--green)' : a.type === 'meeting' ? 'var(--purple)' : 'var(--amber)'}">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
            <div style="flex:1">
              <div style="font-weight:800;font-size:12.5px;display:flex;align-items:center;gap:6px">
                <span>${typeIcons[a.type] || '📌'}</span>
                <span>${esc(a.type.charAt(0).toUpperCase() + a.type.slice(1))}</span>
              </div>
              <div style="font-size:11.5px;color:var(--text-2);margin-top:4px;line-height:1.5">${esc(a.note)}</div>
              <div style="font-size:10.5px;color:var(--text-3);margin-top:4px">
                📅 ${esc(a.date || '—')}${a.duration ? ' · ⏱️ ' + esc(a.duration) : ''} · 👤 ${esc(a.byName || 'Unknown')}
              </div>
            </div>
            <button class="btn btn-xs btn-ghost btn-icon" onclick="deleteActivity('${a.id}', event)" title="Delete">🗑️</button>
          </div>
        </div>
      `).join('')
    : '<div style="text-align:center;padding:30px;color:var(--text-3);font-size:12px">📋 No activities yet — log your first call!</div>';

  const html = `
    <div class="modal-bg act" id="activityLogModal" style="z-index:10000">
      <div class="modal narrow">
        <div class="modal-head">
          <h2>📋 Activity Log — ${esc(f.name)}</h2>
          <button class="close-btn" onclick="this.closest('.modal-bg').remove()">✕</button>
        </div>
        <div class="modal-body">
          <div style="padding:14px;background:linear-gradient(135deg,var(--primary-bg),var(--card));border-radius:12px;margin-bottom:16px;border:1px solid var(--primary-light)">
            <div style="font-size:13px;font-weight:800">${esc(f.name)}</div>
            <div style="font-size:11.5px;color:var(--text-2);margin-top:2px">📞 ${esc(f.phone)}</div>
          </div>

          <div class="grid-2" style="margin-bottom:14px">
            <div class="field">
              <label>Type</label>
              <select id="actType">
                <option value="call">📞 Phone Call</option>
                <option value="whatsapp">💬 WhatsApp</option>
                <option value="meeting">🤝 Meeting</option>
                <option value="email">✉️ Email</option>
                <option value="note">📝 Note</option>
                <option value="other">📌 Other</option>
              </select>
            </div>
            <div class="field"><label>Date</label><input type="date" id="actDate"></div>
            <div class="field"><label>Duration (optional)</label><input type="text" id="actDuration" placeholder="e.g., 15 min"></div>
            <div class="field">
              <label>Outcome</label>
              <select id="actOutcome">
                <option value="">-- No change --</option>
                <option value="contacted">→ Contacted</option>
                <option value="qualified">→ Qualified</option>
                <option value="quoted">→ Quotation Sent</option>
                <option value="negotiating">→ Negotiating</option>
                <option value="payment_pending">→ Payment Pending</option>
                <option value="won">→ Won</option>
                <option value="lost">→ Lost</option>
                <option value="hold">→ On Hold</option>
              </select>
            </div>
            <div class="field">
              <label>Call result</label>
              <select id="actCallResult">
                <option value="">Not a call / Not set</option>
                <option value="connected">Connected</option>
                <option value="no_answer">No answer</option>
                <option value="busy">Busy</option>
                <option value="voicemail">Voicemail</option>
              </select>
            </div>
          </div>

          <div class="field" style="margin-bottom:14px">
            <label>Note *</label>
            <textarea id="actNote" rows="3" placeholder="What happened? Next action?" style="min-height:80px"></textarea>
          </div>

          <button class="btn btn-primary" style="width:100%;justify-content:center;margin-bottom:20px" onclick="saveActivity()">
            ➕ Log Activity
          </button>

          <div style="font-size:11.5px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:var(--text-2);margin-bottom:10px">
            History (${activities.length})
          </div>
          <div>${listHtml}</div>
        </div>
        <div class="modal-foot">
          <div></div>
          <div class="right-actions">
            <button class="btn btn-secondary" onclick="this.closest('.modal-bg').remove()">Close</button>
          </div>
        </div>
      </div>
    </div>
  `;
  document.getElementById('modalsContainer').insertAdjacentHTML('beforeend', html);
  if ($('actDate')) $('actDate').value = today();
}

async function saveActivity() {
  const followupId = currentFollowupActivityId;
  if (!followupId) return;
  const f = STORE.followups.find(x => x.id === followupId);
  if (!f) return;

  const note = ($('actNote')?.value || '').trim();
  if (!note) { toast('Note required', 'error'); return; }

  const user = window.firebaseAuth?.currentUser;
  const profile = await dbGetUserProfile().catch(() => ({})) || {};
  const byName = profile.name || user?.displayName || user?.email?.split('@')[0] || 'Unknown';

  const activity = {
    id: 'act_' + Date.now(),
    type: $('actType')?.value || 'note',
    date: $('actDate')?.value || today(),
    duration: $('actDuration')?.value || '',
    note,
    outcome: $('actOutcome')?.value || '',
    callOutcome: $('actType')?.value === 'call' ? ($('actCallResult')?.value || '') : '',
    verification: 'manual',
    by: user?.uid || null,
    byName,
    createdAt: Date.now()
  };

  if (!f.activities) f.activities = [];
  f.activities.push(activity);

  if (activity.outcome) {
    const previousStatus = normalizeLeadStatus(f.status);
    if (activity.outcome === 'lost' && !f.lostReason) {
      const reason = prompt('Lost reason is mandatory. Enter the reason:');
      if (!reason?.trim()) {
        f.activities.pop();
        toast('Lost reason required', 'error');
        return;
      }
      f.lostReason = reason.trim();
    }
    f.status = activity.outcome;
    if (['won', 'lost', 'hold'].includes(activity.outcome)) f.completed = true;
    else f.completed = false;
    if (previousStatus !== activity.outcome) {
      if (!f.auditTrail) f.auditTrail = [];
      f.auditTrail.push({
        id: 'audit_status_' + Date.now(),
        type: 'status',
        from: previousStatus,
        to: activity.outcome,
        by: user?.uid || null,
        byName,
        createdAt: Date.now()
      });
    }
  }

  f.updatedAt = Date.now();
  await dbSave(STORES.followups, f);
  STORE.followups = await dbGetAll(STORES.followups);

  document.getElementById('activityLogModal')?.remove();
  openActivityLog(followupId);
  renderFollowups();
  toast('✅ Activity logged');
}

async function deleteActivity(activityId, event) {
  if (event) event.stopPropagation();
  const followupId = currentFollowupActivityId;
  if (!followupId) return;
  const f = STORE.followups.find(x => x.id === followupId);
  if (!f) return;
  if (!confirm('Delete this activity?')) return;

  f.activities = (f.activities || []).filter(a => a.id !== activityId);
  f.updatedAt = Date.now();
  await dbSave(STORES.followups, f);
  STORE.followups = await dbGetAll(STORES.followups);
  document.getElementById('activityLogModal')?.remove();
  openActivityLog(followupId);
  toast('Activity deleted', 'warning');
}

/* ==================== FILTERS ==================== */
function followFilterAssignedChange(v) { followFilterAssigned = v || 'all'; renderFollowups(); }
function followFilterStatusChange(v) { followFilterStatus = v || 'all'; renderFollowups(); }
function followFilterPriorityChange(v) { followFilterPriority = v || 'all'; renderFollowups(); }
function followFilterDateChange(v) {
  followFilterDateRange = v || 'all';
  followFilterDateFrom = '';
  followFilterDateTo = '';
  if ($('followFilterDateFrom')) $('followFilterDateFrom').value = '';
  if ($('followFilterDateTo')) $('followFilterDateTo').value = '';
  renderFollowups();
}
function followSearchChange(v) { followSearchQuery = String(v || '').trim().toLowerCase(); renderFollowups(); }
function followDateRangeChange() {
  followFilterDateFrom = $('followFilterDateFrom')?.value || '';
  followFilterDateTo = $('followFilterDateTo')?.value || '';
  followFilterDateRange = 'all';
  if ($('followFilterDate')) $('followFilterDate').value = 'all';
  renderFollowups();
}
function followFilterServiceChange(v) { followFilterService = v || 'all'; renderFollowups(); }
function followFilterCampaignChange(v) { followFilterCampaign = v || 'all'; renderFollowups(); }

function clearFollowFilters() {
  followFilterAssigned = 'all';
  followFilterStatus = 'all';
  followFilterPriority = 'all';
  followFilterDateRange = 'all';
  followFilterDateFrom = '';
  followFilterDateTo = '';
  followFilterService = 'all';
  followFilterCampaign = 'all';
  followSearchQuery = '';
  ['followFilterAssigned', 'followFilterStatus', 'followFilterPriority', 'followFilterDate', 'followFilterService', 'followFilterCampaign'].forEach(id => {
    const el = $(id);
    if (el) el.value = 'all';
  });
  if ($('followFilterDateFrom')) $('followFilterDateFrom').value = '';
  if ($('followFilterDateTo')) $('followFilterDateTo').value = '';
  const searchEl = $('followSearchInput');
  if (searchEl) searchEl.value = '';
  renderFollowups();
}

function getFilteredFollowups() {
  const todayStr = today();
  const weekEnd = new Date(`${todayStr}T00:00:00`);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const weekEndStr = [
    weekEnd.getFullYear(),
    String(weekEnd.getMonth() + 1).padStart(2, '0'),
    String(weekEnd.getDate()).padStart(2, '0')
  ].join('-');

  let list = (STORE.followups || []).filter(Boolean);

  if (followFilterAssigned !== 'all') {
    list = list.filter(f => String(f.assignedTo || '') === String(followFilterAssigned));
  }
  if (followFilterPriority !== 'all') {
    list = list.filter(f => {
      return normalizeLeadPriority(f.priority) === followFilterPriority;
    });
  }
  if (followFilterStatus !== 'all') {
    list = list.filter(f => normalizeLeadStatus(f.status) === followFilterStatus);
  }
  if (followFilterService !== 'all') {
    list = list.filter(f =>
      String(f.serviceInterest || '').trim().toLowerCase() === String(followFilterService).trim().toLowerCase()
    );
  }
  if (followFilterCampaign !== 'all') {
    list = list.filter(f =>
      String(f.campaign || '').trim().toLowerCase() === String(followFilterCampaign).trim().toLowerCase()
    );
  }
  if (followFilterDateRange === 'today') {
    list = list.filter(f => getFollowupDeadline(f) === todayStr && isLeadOpen(f));
  } else if (followFilterDateRange === 'week') {
    list = list.filter(f => {
      const deadline = getFollowupDeadline(f);
      return deadline && deadline >= todayStr && deadline <= weekEndStr && isLeadOpen(f);
    });
  } else if (followFilterDateRange === 'overdue') {
    list = list.filter(isFollowupOverdue);
  }
  if (followFilterDateFrom) {
    list = list.filter(f => getFollowupEntryDate(f) >= followFilterDateFrom);
  }
  if (followFilterDateTo) {
    list = list.filter(f => getFollowupEntryDate(f) <= followFilterDateTo);
  }

  if (followSearchQuery) {
    const q = followSearchQuery;
    list = list.filter(f => {
      const tags = Array.isArray(f.tags)
        ? f.tags
        : String(f.tags || '').split(',');
      return [f.name, f.phone, f.email, f.subject, ...tags]
        .some(value => String(value || '').toLowerCase().includes(q));
    });
  }

  return list;
}

function renderControlSummary() {
  const el = $('fkControlSummary');
  if (!el) return;

  const leads = STORE.followups || [];
  const counts = {};
  Object.keys(LEAD_STATUSES).forEach(k => counts[k] = 0);
  leads.forEach(f => {
    const status = normalizeLeadStatus(f.status);
    counts[status] = (counts[status] || 0) + 1;
  });
  const hot = leads.filter(f => ['hot', 'high'].includes(f.priority)).length;
  const overdue = leads.filter(isFollowupOverdue).length;
  const confirmedStatuses = ['Confirmed', 'Paid', 'Visa Processing', 'Ticketed', 'Completed'];
  const bookings = (STORE.packages || []).filter(p => confirmedStatuses.includes(p.status));
  const profit = bookings.reduce((sum, p) => sum + (Number(p.actualProfit) || 0), 0);

  const cards = [
    ['Total', leads.length, 'var(--primary)'],
    ['New', counts.new, '#3b82f6'],
    ['Contacted', counts.contacted, '#8b5cf6'],
    ['Qualified', counts.qualified, '#f97316'],
    ['Quotation Sent', counts.quoted, '#eab308'],
    ['Won', counts.won, '#22c55e'],
    ['Lost / Hold', counts.lost + (counts.hold || 0), '#ef4444'],
    ['Hot', hot, '#dc2626'],
    ['Overdue', overdue, '#b91c1c'],
    ['Bookings', bookings.length, '#16a34a'],
    ['Profit', fmt(profit), '#059669']
  ];

  el.innerHTML = cards.map(([label, value, color]) =>
    `<div class="fk-summary-card" style="--fk-card-color:${color}">
      <div class="fk-summary-value">${esc(String(value))}</div>
      <div class="fk-summary-label">${esc(label)}</div>
    </div>`
  ).join('') + `
    <div class="fk-accountability">
      <div class="fk-accountability-head"><b>Owner Sales Control Room</b><span>Staff accountability & overdue control</span></div>
      <div class="fk-workload-grid">
      ${TEAM_MEMBERS.map(m => {
        const owned = leads.filter(f => String(f.assignedTo || '') === String(m.id));
        const open = owned.filter(isLeadOpen);
        const overdueStaff = owned.filter(isFollowupOverdue).length;
        const won = owned.filter(f => normalizeLeadStatus(f.status) === 'won').length;
        const photo = getAssignedPhoto(m.id);
        return `<div class="fk-workload-card">
          <div class="fk-workload-avatar">${photo ? `<img src="${esc(photo)}" alt="">` : esc((m.name || '?').charAt(0).toUpperCase())}</div>
          <div class="fk-workload-main">
            <div class="fk-workload-name">${esc(m.name)}</div>
            <div class="fk-workload-meta">
              <span><b>${owned.length}</b> handled</span>
              <span><b>${open.length}</b> open</span>
              <span><b>${overdueStaff}</b> overdue</span>
              <span><b>${won}</b> won</span>
            </div>
          </div>
        </div>`;
      }).join('')}
      </div>
      ${TEAM_MEMBERS.map(m => {
        const owned = leads.filter(f => String(f.assignedTo || '') === String(m.id));
        const open = owned.filter(isLeadOpen);
        const activities = owned.flatMap(f => f.activities || []);
        const calls = activities.filter(a => a.type === 'call');
        const whatsapp = activities.filter(a => a.type === 'whatsapp');
        const qualified = owned.filter(f => normalizeLeadStatus(f.status) === 'qualified').length;
        const quoted = owned.filter(f => normalizeLeadStatus(f.status) === 'quoted').length;
        const won = owned.filter(f => normalizeLeadStatus(f.status) === 'won').length;
        const lost = owned.filter(f => normalizeLeadStatus(f.status) === 'lost').length;
        const overdueStaff = owned.filter(isFollowupOverdue).length;
        const dueStaff = open.filter(f => (f.nextDate || f.date) && (f.nextDate || f.date) <= today()).length;
        const completedStaff = owned.filter(f => !!f.completed).length;
        const phoneSet = owned.map(f => String(f.phone || '').replace(/\D/g,'')).filter(Boolean);
        const staffPackages = (STORE.packages || []).filter(p =>
          phoneSet.includes(String(p.customerPhone || '').replace(/\D/g,'')) ||
          String(p.assignedTo || '') === String(m.id)
        );
        const staffProfit = staffPackages.reduce((sum, p) => sum + (Number(p.actualProfit) || 0), 0);
        const conversion = owned.length ? ((won / owned.length) * 100).toFixed(1) : '0.0';
        return `<div class="fk-staff-row">
          <div><b>${esc(m.name)}</b><small>${esc(m.role || 'staff')}</small></div>
          <div><b>${owned.length}</b><small>Assigned</small></div>
          <div><b>${owned.length}</b><small>Unique Worked</small></div>
          <div><b>${open.length}</b><small>Open</small></div>
          <div><b>${calls.length}</b><small>Calls</small></div>
          <div><b>${whatsapp.length}</b><small>WhatsApp</small></div>
          <div><b>${qualified}</b><small>Qualified</small></div>
          <div><b>${quoted}</b><small>Quoted</small></div>
          <div><b>${dueStaff}</b><small>Follow-ups Due</small></div>
          <div><b>${completedStaff}</b><small>Completed</small></div>
          <div><b>${overdueStaff}</b><small>Overdue</small></div>
          <div><b>${won}/${lost}</b><small>Won / Lost</small></div>
          <div><b>${conversion}%</b><small>Conversion</small></div>
          <div><b>${fmt(staffProfit)}</b><small>Profit</small></div>
        </div>`;
      }).join('')}
    </div>`;
}

/* ==================== MAIN RENDER ==================== */
function renderFollowups() {
  if (isStaff()) {
    switchFollowTab('daily');
    return;
  }
  if (currentFollowTab === 'package') {
    renderPackageFollowTab();
    return;
  }

  const exportMonth = $('followExportMonth');
  if (exportMonth && !exportMonth.value) {
    const now = new Date();
    exportMonth.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }

  /* Populate team dropdown */
  const assignedEl = $('followFilterAssigned');
  if (assignedEl && TEAM_MEMBERS.length) {
    const cur = assignedEl.value;
    assignedEl.innerHTML = '<option value="all">👥 All Team</option>' +
      TEAM_MEMBERS.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
    assignedEl.value = cur || 'all';
  }

  const statusEl = $('followFilterStatus');
  if (statusEl) {
    const cur = statusEl.value || 'all';
    statusEl.innerHTML = '<option value="all">📊 All Pipeline</option>' +
      Object.entries(LEAD_STATUSES).map(([key, cfg]) => `<option value="${key}">${cfg.icon} ${cfg.label}</option>`).join('');
    statusEl.value = cur;
  }

  const serviceEl = $('followFilterService');
  if (serviceEl) {
    const cur = serviceEl.value || 'all';
    const services = [...new Map((STORE.followups || [])
      .map(f => String(f.serviceInterest || '').trim())
      .filter(Boolean)
      .map(value => [value.toLowerCase(), value])).values()].sort();
    serviceEl.innerHTML = '<option value="all">🧳 All Services</option>' +
      services.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    serviceEl.value = cur;
  }

  const campaignEl = $('followFilterCampaign');
  if (campaignEl) {
    const cur = campaignEl.value || 'all';
    const campaigns = [...new Map((STORE.followups || [])
      .map(f => String(f.campaign || '').trim())
      .filter(Boolean)
      .map(value => [value.toLowerCase(), value])).values()].sort();
    campaignEl.innerHTML = '<option value="all">📣 All Campaigns</option>' +
      campaigns.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    campaignEl.value = cur;
  }

  renderControlSummary();

  /* Header sub */
  const allFollowups = STORE.followups || [];
  const activeCount = allFollowups.filter(f => !f.completed).length;
  const wonCount = allFollowups.filter(f => normalizeLeadStatus(f.status) === 'won').length;
  const totalValue = allFollowups.filter(f => !f.completed).reduce((s, f) => s + (Number(f.estimatedValue) || 0), 0);
  const subEl = $('fkHeaderSub');
  if (subEl) {
    subEl.innerHTML = `<span class="fk-live-dot"></span> ${activeCount} active · 💰 ৳${totalValue.toLocaleString()} · ✅ ${wonCount} won`;
  }

  const filtered = getFilteredFollowups();
  const resultCount = $('fkFilterResultCount');
  if (resultCount) {
    resultCount.textContent = `Showing ${filtered.length} of ${allFollowups.length} entries`;
  }

  if (followViewMode === 'kanban') {
    renderKanban(filtered);
  } else {
    renderListView(filtered);
  }
}

async function refreshFollowups() {
  if (!isAdmin() && !isStaff()) {
    toast('You do not have permission to refresh follow-ups.', 'error');
    return;
  }
  if (currentFollowTab === 'daily') {
    await refreshDailyLeadEntries();
    return;
  }

  const button = $('followRefreshButton');
  const originalText = button?.textContent || '↻ Refresh';
  if (button) {
    button.disabled = true;
    button.textContent = '↻ Refreshing...';
    button.setAttribute('aria-busy', 'true');
  }

  try {
    if (typeof collectionCache !== 'undefined') {
      collectionCache.delete(STORES.packages);
      if (currentFollowTab !== 'package') collectionCache.delete(STORES.followups);
    }

    if (currentFollowTab === 'package') {
      STORE.packages = await dbGetAll(STORES.packages);
    } else {
      const [followups, packages] = await Promise.all([
        dbGetAll(STORES.followups),
        dbGetAll(STORES.packages)
      ]);
      STORE.followups = followups;
      STORE.packages = packages;
    }

    renderFollowups();
    updateSidebarBadges();
    toast('✅ Follow-ups refreshed');
  } catch (e) {
    toast('Refresh failed: ' + e.message, 'error');
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = originalText;
      button.removeAttribute('aria-busy');
    }
  }
}

/* ==================== KANBAN RENDER ==================== */
function renderKanban(filtered) {
  const el = $('fkKanban');
  if (!el) return;

  const todayStr = today();

  /* Group by status */
  const groups = {};
  Object.keys(LEAD_STATUSES).forEach(k => groups[k] = []);
  filtered.forEach(f => {
    const s = normalizeLeadStatus(f.status);
    if (groups[s]) groups[s].push(f);
    else groups['new'].push(f);
  });

  el.innerHTML = Object.entries(LEAD_STATUSES).map(([key, cfg]) => {
    const leads = groups[key];
    return `
      <div class="fk-column" data-status="${key}">
        <div class="fk-column-head" style="background:${cfg.bg};border-color:${cfg.color}44">
          <div class="fk-column-head-left">
            <span class="fk-column-icon" style="color:${cfg.color}">${cfg.icon}</span>
            <span class="fk-column-title" style="color:${cfg.color}">${cfg.label}</span>
          </div>
          <span class="fk-column-count" style="background:${cfg.color};color:#fff">${leads.length}</span>
        </div>

        <div class="fk-column-body" data-status="${key}">
          ${leads.length ? leads.map(f => renderKanbanCard(f, todayStr)).join('') : '<div class="fk-empty-col">No leads</div>'}
        </div>

        <button class="fk-add-card" onclick="openFollowSetup(null, '${key}')">
          <span>➕</span> Add Card
        </button>
      </div>
    `;
  }).join('');

  /* Init drag-drop */
  initKanbanSortable();
}

function renderKanbanCard(f, todayStr) {
  const deadline = f.nextDate || f.date;
  const isOverdue = isFollowupOverdue(f);
  const isToday = deadline === todayStr && isLeadOpen(f);
  const assignedName = getAssignedName(f.assignedTo);
  const assignedPhoto = getAssignedPhoto(f.assignedTo);
  const priorityLabel = { cold: '🔵 Cold', warm: '🟠 Warm', hot: '🔥 Hot', low: '🔵 Cold', medium: '🟠 Warm', high: '🔥 Hot' }[f.priority || 'warm'];
  const activityCount = (f.activities || []).length;
  const sourceLabel = f.source ? LEAD_SOURCES.find(s => s.id === f.source)?.label : '';
  const latest = getLeadActivity(f);
  const serviceLabel = f.serviceInterest ? `🧳 ${esc(f.serviceInterest)}${f.packageInterest ? ' · ' + esc(f.packageInterest) : ''}` : '';

  return `
    <div class="fk-card" data-id="${f.id}" onclick="openLeadDetail(${f.id})">
      <div class="fk-card-head">
        <div class="fk-card-avatar ${assignedPhoto ? 'has-photo' : ''}">
          ${assignedPhoto
            ? `<img src="${assignedPhoto}" alt="">`
            : `<span>${(assignedName[0] || '?').toUpperCase()}</span>`}
        </div>
        <div class="fk-card-title-wrap">
          <div class="fk-card-name">${esc(f.name)}</div>
          <div class="fk-card-phone">📞 ${esc(f.phone)}</div>
        </div>
        <div class="fk-card-priority">${priorityLabel}</div>
      </div>

      ${f.subject ? `<div class="fk-card-subject">${esc(f.subject)}</div>` : ''}
      ${serviceLabel ? `<div class="fk-card-service">${serviceLabel}</div>` : ''}

      ${f.estimatedValue ? `
        <div class="fk-card-value">
          💰 ৳ ${Number(f.estimatedValue).toLocaleString()}
        </div>
      ` : ''}

      <div class="fk-card-meta">
        ${deadline ? `<span class="${isOverdue ? 'overdue' : isToday ? 'today' : ''}">📅 ${esc(deadline)}${f.time ? ' · ' + esc(f.time) : ''}${isOverdue ? ' ⚠️ Overdue' : isToday ? ' 🔥 Today' : ''}</span>` : ''}
        ${sourceLabel ? `<span>${sourceLabel}</span>` : ''}
        ${f.nextAction ? `<span>✅ ${esc(f.nextAction)}</span>` : ''}
        ${latest ? `<span>🕘 ${esc(latest.type || 'activity')} · ${esc(latest.date || '')}</span>` : '<span>🕘 No activity</span>'}
      </div>

      ${(f.tags || []).length ? `
        <div class="fk-card-tags">
          ${f.tags.slice(0, 3).map(t => `<span class="fk-tag">${esc(t)}</span>`).join('')}
          ${f.tags.length > 3 ? `<span class="fk-tag fk-tag-more">+${f.tags.length - 3}</span>` : ''}
        </div>
      ` : ''}

      <div class="fk-card-footer">
        <div class="fk-card-assignee" title="Assigned to ${esc(assignedName)}">
          <span class="fk-assignee-dot"></span>
          ${esc(assignedName)}
        </div>
        <div class="fk-card-actions" onclick="event.stopPropagation()">
          ${activityCount ? `<span class="fk-card-activity">📋 ${activityCount}</span>` : ''}
          <button class="fk-mini-btn green" onclick="followWhatsApp('${esc(f.phone)}','${esc(f.name)}', event)" title="WhatsApp">💬</button>
          <button class="fk-mini-btn blue" onclick="followCall('${esc(f.phone)}', event)" title="Call">📞</button>
          <button class="fk-mini-btn purple" onclick="openActivityLog(${f.id})" title="Log">📋</button>
          <button class="fk-mini-btn danger" onclick="deleteFollowup(${f.id})" title="Delete">🗑️</button>
        </div>
      </div>
    </div>
  `;
}

/* ==================== KANBAN DRAG-DROP ==================== */
function initKanbanSortable() {
  if (typeof Sortable === 'undefined') return;

  document.querySelectorAll('.fk-column-body').forEach(body => {
    new Sortable(body, {
      group: 'follow-kanban',
      animation: 180,
      ghostClass: 'fk-ghost',
      dragClass: 'fk-dragging',
      handle: '.fk-card',
      onEnd: async (evt) => {
        const cardId = parseInt(evt.item.dataset.id);
        const newStatus = evt.to.dataset.status;
        const oldStatus = evt.from.dataset.status;

        if (!cardId || !newStatus || newStatus === oldStatus) return;

        const f = STORE.followups.find(x => x.id === cardId);
        if (!f) return;

        if (newStatus === 'lost' && !f.lostReason) {
          const reason = prompt('Lost reason is mandatory. Enter the reason:');
          if (!reason?.trim()) {
            renderFollowups();
            toast('Lost reason required', 'error');
            return;
          }
          f.lostReason = reason.trim();
        }
        if (newStatus === 'new') {
          f.completed = false;
        }
        f.status = newStatus;
        f.completed = ['won', 'lost', 'hold'].includes(newStatus);
        f.updatedAt = Date.now();
        f.auditTrail = (f.auditTrail || []).concat({
          id: 'audit_status_' + Date.now(),
          type: 'status',
          from: normalizeLeadStatus(oldStatus),
          to: newStatus,
          by: window.firebaseAuth?.currentUser?.uid || null,
          createdAt: Date.now()
        });

        try {
          await dbSave(STORES.followups, f);
          STORE.followups = await dbGetAll(STORES.followups);
          renderFollowups();
          updateSidebarBadges();
          toast(`✅ Moved to ${LEAD_STATUSES[newStatus]?.label || newStatus}`, 'success');
        } catch (e) {
          toast('Failed: ' + e.message, 'error');
          renderFollowups();
        }
      }
    });
  });
}

/* ==================== LIST VIEW ==================== */
function renderListView(filtered) {
  const el = $('fkList');
  if (!el) return;

  const todayStr = today();

  if (!filtered.length) {
    el.innerHTML = '<div class="empty"><div class="ic">🔔</div><div class="tx">No leads match your filters</div></div>';
    return;
  }

  el.innerHTML = filtered.map(f => {
    const statusKey = normalizeLeadStatus(f.status);
    const status = LEAD_STATUSES[statusKey] || LEAD_STATUSES.new;
    const statusResolved = LEAD_STATUSES[statusKey] || LEAD_STATUSES.new;
    const isOverdue = isFollowupOverdue(f);
    const assignedName = getAssignedName(f.assignedTo);
    const assignedPhoto = getAssignedPhoto(f.assignedTo);
    const priorityLabel = { cold: '🔵', warm: '🟠', hot: '🔥', low: '🔵', medium: '🟠', high: '🔥' }[f.priority || 'warm'];

    return `
      <div class="follow-lead-card" onclick="openLeadDetail(${f.id})">
        <div class="followup-icon" style="background:${statusResolved.bg};color:${statusResolved.color};border:1.5px solid ${statusResolved.color}33">
          👤
        </div>
        <div class="follow-lead-info">
          <div class="follow-lead-head">
            <h4>${esc(f.name)}</h4>
            <span class="follow-status-badge" style="background:${status.bg};color:${status.color};border:1px solid ${status.color}44">
              ${status.icon} ${status.label}
            </span>
            ${isOverdue ? '<span class="follow-status-badge" style="background:var(--red-bg);color:var(--red);border:1px solid var(--red)44">⚠️ Overdue</span>' : ''}
          </div>
          <div class="follow-lead-meta">
            <span>📞 ${esc(f.phone)}</span>
            ${f.estimatedValue ? `<span style="color:var(--green);font-weight:800">💰 ${fmt(f.estimatedValue)}</span>` : ''}
            <span>${priorityLabel} ${esc(f.priority || 'medium').toUpperCase()}</span>
          </div>
          <div class="follow-lead-meta2">
            <span style="display:flex;align-items:center;gap:5px">
              ${assignedPhoto ? `<img src="${assignedPhoto}" style="width:18px;height:18px;border-radius:50%;object-fit:cover">` : ''}
              <span style="font-weight:700;color:var(--text-2)">${esc(assignedName)}</span>
            </span>
            <span>📅 ${esc(f.date || '—')}</span>
          </div>
        </div>
        <div class="follow-lead-actions" onclick="event.stopPropagation()">
          <button class="follow-action-btn green" onclick="followWhatsApp('${esc(f.phone)}','${esc(f.name)}', event)">💬</button>
          <button class="follow-action-btn blue" onclick="followCall('${esc(f.phone)}', event)">📞</button>
          <button class="follow-action-btn purple" onclick="openActivityLog(${f.id})">📋</button>
          <button class="follow-action-btn" onclick="openFollowSetup(${f.id})">✏️</button>
          <button class="follow-action-btn red" onclick="deleteFollowup(${f.id})">🗑️</button>
        </div>
      </div>
    `;
  }).join('');
}

/* ==================== PACKAGE FOLLOW TAB ==================== */
function renderPackageFollowTab() {
  const el = $('fkList');
  if (!el) return;

  const todayStr = today();
  const inactiveStatuses = ['Confirmed', 'Paid', 'Travelled', 'Completed', 'Cancelled'];
  const followups = (STORE.packages || []).filter(p =>
    p.status === 'Follow-up' ||
    (p.followupDate && !inactiveStatuses.includes(p.status))
  ).map(p => ({
    ...p,
    effectiveFollowupDate: p.followupDate || todayStr
  })).sort((a, b) => {
    if (a.effectiveFollowupDate !== b.effectiveFollowupDate) {
      return a.effectiveFollowupDate.localeCompare(b.effectiveFollowupDate);
    }
    return String(b.updatedAt || b.createdAt || 0).localeCompare(String(a.updatedAt || a.createdAt || 0));
  });

  const overdue = followups.filter(p => p.effectiveFollowupDate < todayStr);
  const todayItems = followups.filter(p => p.effectiveFollowupDate === todayStr);
  const upcoming = followups.filter(p => p.effectiveFollowupDate > todayStr);
  const statusFollowups = followups.filter(p => p.status === 'Follow-up');

  if (!followups.length) {
    el.innerHTML = `
      <div class="package-follow-empty">
        <div class="package-follow-empty-icon">📦</div>
        <h3>No package follow-ups yet</h3>
        <p>Set package status to <b>Follow-up</b> to add it here automatically.</p>
      </div>`;
    return;
  }

  el.innerHTML = `
    <div class="package-follow-overview">
      <div class="package-follow-stat purple"><div class="stat-icon">📦</div><div><b>${followups.length}</b><span>All Follow-ups</span></div></div>
      <div class="package-follow-stat red"><div class="stat-icon">⚠️</div><div><b>${overdue.length}</b><span>Overdue</span></div></div>
      <div class="package-follow-stat amber"><div class="stat-icon">🔥</div><div><b>${todayItems.length}</b><span>Today</span></div></div>
      <div class="package-follow-stat green"><div class="stat-icon">🗓️</div><div><b>${upcoming.length}</b><span>Upcoming</span></div></div>
      <div class="package-follow-stat blue"><div class="stat-icon">🎯</div><div><b>${statusFollowups.length}</b><span>Status: Follow-up</span></div></div>
    </div>
    <div class="package-follow-list">
      ${followups.map(p => {
    const cls = (p.status || 'draft').toLowerCase().replace(/\s+/g, '-');
    const isOverdue = p.effectiveFollowupDate < todayStr;
    const isToday = p.effectiveFollowupDate === todayStr;
    const stateLabel = isOverdue ? 'Overdue' : isToday ? 'Today' : 'Upcoming';
    const stateClass = isOverdue ? 'overdue' : isToday ? 'today' : 'upcoming';
    return `<div class="package-follow-card ${stateClass}" onclick="viewPackage(${p.id})">
      <div class="package-follow-card-icon">📦</div>
      <div class="package-follow-card-main">
        <div class="package-follow-card-head">
          <h4>${esc(p.name) || 'Untitled Package'}</h4>
          <span class="package-follow-state ${stateClass}">${isOverdue ? '⚠️' : isToday ? '🔥' : '🗓️'} ${stateLabel}</span>
        </div>
        <div class="package-follow-meta">
          <span>👤 ${esc(p.customerName) || '—'}</span>
          <span>📞 ${esc(p.customerPhone) || '—'}</span>
          <span>🗓️ ${esc(p.effectiveFollowupDate)}</span>
        </div>
      </div>
      <div class="package-follow-card-side">
        <span class="pkg-row-badge ${cls}">${esc(p.status || 'Draft')}</span>
        <strong>${fmt(p.grandTotal)}</strong>
      </div>
    </div>`;
      }).join('')}
    </div>`;
}

/* ==================== QUICK CONTACT ==================== */
function followWhatsApp(phone, name, event) {
  if (event) event.stopPropagation();
  if (!phone) { toast('No phone number', 'error'); return; }
  let clean = String(phone).replace(/\D/g, '');
  if (clean.startsWith('01')) clean = '88' + clean;
  else if (clean.startsWith('1') && clean.length === 10) clean = '880' + clean;
  const msg = `আসসালামু আলাইকুম ${name},\n\nআপনার Umrah প্যাকেজ নিয়ে কথা বলতে চাই। কখন যোগাযোগ করতে পারি?`;
  logSystemContactEvent('whatsapp', phone, name);
  window.open(`https://wa.me/${clean}?text=${encodeURIComponent(msg)}`, '_blank');
}

function followCall(phone, event) {
  if (event) event.stopPropagation();
  if (!phone) { toast('No phone number', 'error'); return; }
  logSystemContactEvent('call', phone, '');
  window.location.href = `tel:${phone}`;
}

async function logSystemContactEvent(type, phone, name) {
  const cleanPhone = String(phone || '').replace(/\D/g, '');
  const f = (STORE.followups || []).find(x =>
    String(x.phone || '').replace(/\D/g, '') === cleanPhone
  );
  if (!f) return;
  const user = window.firebaseAuth?.currentUser;
  if (!f.activities) f.activities = [];
  f.activities.push({
    id: 'act_system_' + Date.now(),
    type,
    date: today(),
    duration: '',
    note: type === 'whatsapp'
      ? 'WhatsApp conversation link opened by staff'
      : 'Phone call link initiated by staff',
    outcome: '',
    verification: 'system_initiated',
    by: user?.uid || null,
    byName: user?.displayName || user?.email?.split('@')[0] || 'System',
    createdAt: Date.now()
  });
  f.updatedAt = Date.now();
  await dbSave(STORES.followups, f).catch(e => toast('Activity log failed: ' + e.message, 'error'));
  STORE.followups = await dbGetAll(STORES.followups);
  renderFollowups();
}

/* ==================== INIT ==================== */
window.addEventListener('load', () => {
  setTimeout(async () => {
    if (typeof loadTeamMembers === 'function') await loadTeamMembers();
    /* Show kanban by default on lead tab */
    if (typeof switchFollowTab === 'function') {
      const leadTab = $('followTabLead');
      if (leadTab) leadTab.classList.add('btn-secondary');
      const pkgTab = $('followTabPackage');
      if (pkgTab) pkgTab.classList.add('btn-ghost');
    }
  }, 2000);
});