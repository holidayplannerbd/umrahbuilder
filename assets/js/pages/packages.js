/* ============================================================
   UMRAH BUILDER — PAGES / PACKAGES (v6 — Error Fixed)
   ⭐ Hotel Vendor Cost auto-loads from linked Vendor
   ⭐ Profit = Sell Price - Vendor Cost (Dynamic)
   ============================================================ */

/* pkgSearchQuery declared in state.js */

/* ==================== GET PACKAGE OWNER NAME ==================== */
function getPackageOwnerName(pkg) {
  if (!pkg || !pkg.userId) return '';

  const cu = window.firebaseAuth?.currentUser;

  if (cu && cu.uid === pkg.userId) {
    const s = window.__cachedSettings || {};
    if (s.userName && s.userName.trim()) return s.userName;
    return 'You';
  }

  const uidNameMap = window.__uidNameMap || {};
  if (uidNameMap[pkg.userId]) return uidNameMap[pkg.userId];

  return '';
}

/* ==================== IS MY PACKAGE ==================== */
function isMyPackage(pkg) {
  const cu = window.firebaseAuth?.currentUser;
  return cu && pkg.userId === cu.uid;
}

function getPackageSalesOwnerId(pkg) {
  return String(pkg?.salesOwnerId || pkg?.userId || '');
}

function getPackageSalesOwnerName(pkg) {
  const uid = getPackageSalesOwnerId(pkg);
  if (!uid) return '';
  const profiles = window.__userProfiles || {};
  if (profiles[uid]?.name) return profiles[uid].name;
  if (window.__uidNameMap?.[uid]) return window.__uidNameMap[uid];
  const member = typeof TEAM_MEMBERS !== 'undefined' && TEAM_MEMBERS.find(item => String(item.id) === uid);
  if (member?.name) return member.name;
  return uid === window.firebaseAuth?.currentUser?.uid ? 'You' : 'Team member';
}

function appendPackageActivity(pkg, type, message) {
  const user = window.firebaseAuth?.currentUser;
  const actorName = window.__cachedSettings?.userName
    || user?.displayName
    || user?.email?.split('@')[0]
    || 'Team member';
  const event = {
    id: `activity_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type,
    message,
    actorName,
    createdAt: Date.now()
  };
  return [...(Array.isArray(pkg.activityLog) ? pkg.activityLog : []), event].slice(-50);
}

function packageActivityDate(timestamp, date) {
  const value = Number(timestamp);
  const parsed = Number.isFinite(value) && value > 0
    ? new Date(value)
    : date ? new Date(`${String(date).slice(0, 10)}T00:00:00`) : null;
  return parsed && Number.isFinite(parsed.getTime()) ? parsed.toLocaleString() : 'Date unavailable';
}

const PACKAGE_TRIP_CHECKLIST = [
  { id: 'passport', label: 'Passport details and validity verified' },
  { id: 'visa', label: 'Visa issued and documents checked' },
  { id: 'ticket', label: 'Flight tickets issued' },
  { id: 'hotel', label: 'Hotel booking confirmed' },
  { id: 'transport', label: 'Airport transfer and transport confirmed' },
  { id: 'briefing', label: 'Customer briefing and emergency contact shared' }
];

function getPackageTripChecklist(pkg) {
  const saved = new Map((Array.isArray(pkg.travelChecklist) ? pkg.travelChecklist : [])
    .filter(item => item && item.id !== undefined && item.id !== null)
    .map(item => [String(item.id), item]));
  return PACKAGE_TRIP_CHECKLIST.map(item => ({
    ...item,
    done: !!saved.get(item.id)?.done
  }));
}

function renderPackageTripChecklist(pkg) {
  const items = getPackageTripChecklist(pkg);
  const completed = items.filter(item => item.done).length;
  const canEdit = typeof canDo !== 'function' || canDo('canEditPackage');
  return `<section class="package-trip-checklist" aria-label="Trip checklist">
    <div class="package-trip-checklist-head">
      <div><b>🧳 Trip checklist</b><small>Keep travel tasks in one place</small></div>
      <span class="trip-checklist-progress-text">${completed}/${items.length} done</span>
    </div>
    <div class="trip-checklist-progress"><span style="width:${Math.round(completed / items.length * 100)}%"></span></div>
    <div class="trip-checklist-items">${items.map(item => `
      <label class="trip-checklist-item ${item.done ? 'is-complete' : ''}">
        <input type="checkbox" ${item.done ? 'checked' : ''} ${canEdit ? '' : 'disabled'}
          onchange="togglePackageTripChecklist('${esc(String(pkg.id))}', '${item.id}', this.checked)">
        <span>${esc(item.label)}</span>
      </label>`).join('')}</div>
  </section>`;
}

async function togglePackageTripChecklist(packageId, itemId, checked) {
  if (typeof canDo === 'function' && !canDo('canEditPackage')) {
    toast('You do not have permission to update this checklist.', 'error');
    return false;
  }
  const pkg = (STORE.packages || []).find(item => String(item.id) === String(packageId));
  if (!pkg || !PACKAGE_TRIP_CHECKLIST.some(item => item.id === itemId)) {
    toast('Package checklist is unavailable.', 'error');
    return false;
  }

  const checkbox = document.querySelector(
    `.package-details-modal input[onchange*="'${itemId}'"]`
  );
  const items = getPackageTripChecklist(pkg).map(item =>
    item.id === itemId ? { ...item, done: !!checked } : item
  );
  pkg.travelChecklist = items.map(({ id, done }) => ({ id, done }));
  pkg.updatedAt = Date.now();
  try {
    await dbSave(STORES.packages, pkg);
    const updated = (STORE.packages || []).find(item => String(item.id) === String(packageId));
    const checklist = document.querySelector('.package-details-modal .package-trip-checklist');
    if (checklist && updated) {
      const currentItems = getPackageTripChecklist(updated);
      const completed = currentItems.filter(item => item.done).length;
      const row = checklist.querySelector(`input[onchange*="'${itemId}'"]`)?.closest('.trip-checklist-item');
      if (row) row.classList.toggle('is-complete', !!checked);
      const progressText = checklist.querySelector('.trip-checklist-progress-text');
      if (progressText) progressText.textContent = `${completed}/${currentItems.length} done`;
      const progressBar = checklist.querySelector('.trip-checklist-progress > span');
      if (progressBar) progressBar.style.width = `${Math.round(completed / currentItems.length * 100)}%`;
    }
    if (checkbox) checkbox.checked = !!checked;
    if (typeof recordAuditEvent === 'function') {
      recordAuditEvent('checklist_updated', 'package', packageId, `${itemId} checklist item ${checked ? 'completed' : 'reopened'}`);
    }
    return true;
  } catch (error) {
    if (checkbox) checkbox.checked = !checked;
    console.error('Package checklist update failed:', error);
    toast('Could not save this checklist update: ' + error.message, 'error');
    return false;
  }
}

function renderPackageActivityTimeline(pkg, customer) {
  const events = (Array.isArray(pkg.activityLog) ? pkg.activityLog : []).map(event => ({
    ...event,
    timestamp: Number(event.createdAt) || 0,
    kind: 'package'
  }));
  if (!events.length && pkg.createdAt) {
    events.push({ type: 'package_created', message: 'Package created', actorName: '', timestamp: Number(pkg.createdAt) || 0, kind: 'package' });
  }

  (customer?.payments || []).filter(payment =>
    String(payment.packageId || '') === String(pkg.id)
  ).forEach(payment => events.push({
    type: 'customer_payment',
    message: `Customer payment received · ${fmt(payment.amount)}`,
    actorName: payment.method || 'Customer collection',
    timestamp: Number(payment.createdAt) || 0,
    date: payment.date,
    kind: 'payment'
  }));
  (STORE.vendors || []).forEach(vendor => {
    (vendor.payments || []).filter(payment =>
      String(payment.packageId || '') === String(pkg.id)
    ).forEach(payment => events.push({
      type: 'vendor_payment',
      message: `Vendor payment recorded · ${fmt(payment.amount)}`,
      actorName: [vendor.name, payment.category].filter(Boolean).join(' · '),
      timestamp: Number(payment.createdAt) || 0,
      date: payment.date,
      kind: 'payment'
    }));
  });

  const recent = events.sort((a, b) =>
    (b.timestamp || new Date(`${String(b.date || '').slice(0, 10)}T00:00:00`).getTime() || 0)
    - (a.timestamp || new Date(`${String(a.date || '').slice(0, 10)}T00:00:00`).getTime() || 0)
  ).slice(0, 30);
  return `<details class="package-activity" id="packageActivityTimeline">
    <summary><span>🕘 Package activity</span><small>${recent.length} recent event${recent.length === 1 ? '' : 's'}</small></summary>
    <div class="package-activity-list">${recent.map(event => `
      <div class="package-activity-row">
        <span class="package-activity-dot ${event.kind === 'payment' ? 'is-payment' : ''}"></span>
        <div><b>${esc(event.message || 'Package updated')}</b><small>${esc(event.actorName || 'Team member')} · ${esc(packageActivityDate(event.timestamp, event.date))}</small></div>
      </div>
    `).join('') || '<div class="package-activity-empty">No activity recorded yet.</div>'}</div>
  </details>`;
}

/* ⭐ হোটেল এবং রুম টাইপ অনুযায়ী ভেন্ডরের দাম খুঁজে বের করার ফাংশন */
function getHotelVendorRate(hotelId, cityName, roomType) {
  if (!hotelId) return 0;
  
  // ⭐ এরর ফিক্স: cityName যেন অবশ্যই স্ট্রিং হয়
  const safeCityName = String(cityName || 'Makkah'); 
  
  const cityKey = safeCityName.toLowerCase();
  const masterList = cityKey === 'makkah'
    ? STORE.makkahHotels
    : cityKey === 'madinah' ? STORE.madinahHotels : STORE.vacationHotels;
  const master = masterList.find(h => String(h.id) === String(hotelId));
  
  if (master && master.vendorId) {
    const vendor = STORE.vendors.find(v => String(v.id) === String(master.vendorId));
    if (vendor) {
      const items = vendor.items || vendor.hotels || [];
      const vItem = items.find(it => 
        normalizeHotelName(it.name) === normalizeHotelName(master.name) && 
        (!it.city || normalizeHotelName(it.city) === normalizeHotelName(safeCityName))
      );
      
      if (vItem) {
        if (roomType === 'quad') return Number(vItem.quad) || 0;
        if (roomType === 'triple') return Number(vItem.triple) || 0;
        if (roomType === 'double') return Number(vItem.double) || 0;
        if (roomType === 'single') return Number(vItem.single) || 0;
      }
    }
  }
  return 0;
}

/* ==================== SEARCH ==================== */
function searchPackages(q) {
  pkgSearchQuery = String(q || '').toLowerCase();
  renderPackages();
}

function updatePackageStatusOptions() {
  const select = $('pkgStatusFilter');
  if (!select) return;
  const selected = select.value || 'all';
  const statuses = [...new Set((STORE.packages || []).map(pkg => String(pkg.status || 'Draft')))]
    .sort((a, b) => a.localeCompare(b));
  while (select.options.length > 1) select.remove(1);
  statuses.forEach(status => {
    const option = document.createElement('option');
    option.value = status;
    option.textContent = status;
    select.appendChild(option);
  });
  select.value = statuses.includes(selected) ? selected : 'all';
}

function savePackageFilterView() {
  const search = document.querySelector('#page-packages .search-global input');
  promptSaveFilterView('packages', {
    search: search ? search.value : pkgSearchQuery,
    status: $('pkgStatusFilter')?.value || 'all'
  }, 'pkgSavedViews');
}

function applyPackageFilterView(name) {
  const filters = getSavedFilterView('packages', name);
  if (!filters) return;
  const search = document.querySelector('#page-packages .search-global input');
  if (search) search.value = String(filters.search || '');
  pkgSearchQuery = String(filters.search || '').toLowerCase();
  const status = $('pkgStatusFilter');
  if (status) {
    const savedStatus = String(filters.status || 'all');
    status.value = Array.from(status.options).some(option => option.value === savedStatus) ? savedStatus : 'all';
  }
  renderPackages();
}

function resetPackageFilters() {
  const search = document.querySelector('#page-packages .search-global input');
  if (search) search.value = '';
  pkgSearchQuery = '';
  if ($('pkgStatusFilter')) $('pkgStatusFilter').value = 'all';
  if ($('pkgSavedViews')) $('pkgSavedViews').value = '';
  renderPackages();
}

function globalSearchHandler(q) {
  const query = String(q || '').trim().toLowerCase();
  const results = [];
  const canSearch = page => typeof canAccessPage !== 'function' || canAccessPage(page);
  const matches = values => values.some(value => String(value || '').toLowerCase().includes(query));

  if (query) {
    if (canSearch('packages')) {
      (STORE.packages || []).filter(pkg => matches([
        pkg.name, pkg.refNo, pkg.customerName, pkg.customerPhone, pkg.customerPassport,
        pkg.destinationCity, pkg.destinationCountry
      ])).slice(0, 7).forEach(pkg => results.push({
        type: 'package', id: pkg.id, title: pkg.name || 'Untitled package',
        subtitle: [pkg.refNo, pkg.customerName, pkg.customerPhone].filter(Boolean).join(' · ')
      }));
    }
    if (canSearch('customers')) {
      (STORE.customers || []).filter(customer => matches([
        customer.customerName, customer.phone, customer.email, customer.passport
      ])).slice(0, 7).forEach(customer => results.push({
        type: 'customer', id: customer.id, title: customer.customerName || 'Customer',
        subtitle: [customer.phone, customer.email].filter(Boolean).join(' · ')
      }));
    }
    if (canSearch('vendors')) {
      (STORE.vendors || []).filter(vendor => matches([
        vendor.name, vendor.type, vendor.phone, vendor.email
      ])).slice(0, 7).forEach(vendor => results.push({
        type: 'vendor', id: vendor.id, title: vendor.name || 'Vendor',
        subtitle: [vendor.type, vendor.phone].filter(Boolean).join(' · ')
      }));
    }
  }
  window.globalSearchResults = results.slice(0, 20);
  window.globalSearchActiveIndex = 0;
  renderGlobalSearchResults(query);
}

function renderGlobalSearchResults(query) {
  const resultsEl = $('globalSearchResults');
  if (!resultsEl) return;
  const results = window.globalSearchResults || [];
  if (!query) {
    $('globalSearchInput')?.removeAttribute('aria-activedescendant');
    resultsEl.innerHTML = '<div class="global-search-hint"><span>⌕</span><div><b>Search across your workspace</b><small>Try a customer name, package reference or vendor phone</small></div></div>';
    return;
  }
  if (!results.length) {
    $('globalSearchInput')?.removeAttribute('aria-activedescendant');
    resultsEl.innerHTML = `<div class="global-search-empty">No results for “${esc(query)}”</div>`;
    return;
  }

  const icons = { package: '🕋', customer: '👤', vendor: '🏢' };
  const labels = { package: 'PACKAGE', customer: 'CUSTOMER', vendor: 'VENDOR' };
  resultsEl.innerHTML = results.map((result, index) => `
    <button type="button" class="global-search-result" id="globalSearchOption${index}" role="option" aria-selected="${index === Number(window.globalSearchActiveIndex || 0) ? 'true' : 'false'}"
      onclick="openGlobalSearchResult('${result.type}', ${Number(result.id)})">
      <span class="global-search-result-icon">${icons[result.type]}</span>
      <span class="global-search-result-copy"><b>${esc(result.title)}</b><small>${esc(result.subtitle || 'Open record')}</small></span>
      <span class="global-search-result-type">${labels[result.type]}</span>
    </button>
  `).join('');
}

function openGlobalSearch() {
  const input = $('globalSearchInput');
  if (!input) return;
  input.value = '';
  window.globalSearchActiveIndex = 0;
  input.removeAttribute('aria-activedescendant');
  globalSearchHandler('');
  openModal('globalSearchModal');
  setTimeout(() => input.focus(), 0);
}

function closeGlobalSearch() {
  closeModal('globalSearchModal');
}

function handleGlobalSearchKeydown(event) {
  if (event.key === 'Escape') {
    closeGlobalSearch();
    return;
  }
  const results = window.globalSearchResults || [];
  if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && results.length) {
    event.preventDefault();
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    const current = Number(window.globalSearchActiveIndex || 0);
    window.globalSearchActiveIndex = (current + direction + results.length) % results.length;
    renderGlobalSearchResults(($('globalSearchInput')?.value || '').trim().toLowerCase());
    $('globalSearchInput')?.setAttribute('aria-activedescendant', `globalSearchOption${window.globalSearchActiveIndex}`);
    $('globalSearchOption' + window.globalSearchActiveIndex)?.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (event.key === 'Enter') {
    const selected = results[Number(window.globalSearchActiveIndex || 0)];
    if (selected) openGlobalSearchResult(selected.type, Number(selected.id));
  }
}

async function openGlobalSearchResult(type, id) {
  const routes = { package: 'packages', customer: 'customers', vendor: 'vendors' };
  const page = routes[type];
  if (!page || (typeof canAccessPage === 'function' && !canAccessPage(page))) {
    if (typeof toast === 'function') toast('You do not have access to this record.', 'error');
    return;
  }
  closeGlobalSearch();
  if (type === 'package') {
    await nav('packages', document.querySelector('[data-page=packages]'));
    viewPackage(Number(id));
  } else if (type === 'customer') {
    await nav('customers', document.querySelector('[data-page=customers]'));
    viewCustomer(Number(id));
  } else if (type === 'vendor') {
    openVendorLedger(Number(id));
  }
}

if (!window.globalSearchShortcutInstalled) {
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      openGlobalSearch();
    }
  });
  window.globalSearchShortcutInstalled = true;
}

/* ==================== RENDER PACKAGES LIST ==================== */
function renderPackages() {
  const el = $('packagesList');
  if (!el) return;
  updatePackageStatusOptions();
  populateSavedViewSelect('packages', 'pkgSavedViews');

  let list = STORE.packages.slice();

  const statusFilter = $('pkgStatusFilter')?.value || 'all';
  if (statusFilter !== 'all') {
    list = list.filter(pkg => String(pkg.status || 'Draft') === statusFilter);
  }

  if (pkgSearchQuery) {
    list = list.filter(p =>
      (p.name || '').toLowerCase().includes(pkgSearchQuery) ||
      (p.destinationCity || '').toLowerCase().includes(pkgSearchQuery) ||
      (p.destinationCountry || '').toLowerCase().includes(pkgSearchQuery) ||
      (p.customerName || '').toLowerCase().includes(pkgSearchQuery) ||
      (p.refNo || '').toLowerCase().includes(pkgSearchQuery) ||
      (p.customerPhone || '').toLowerCase().includes(pkgSearchQuery) ||
      (p.customerPassport || '').toLowerCase().includes(pkgSearchQuery)
    );
  }

  list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const canEditPackages = typeof canDo !== 'function' || canDo('canEditPackage');

  if (!list.length) {
    const filtered = Boolean(pkgSearchQuery) || statusFilter !== 'all';
    const message = STORE.packages.length
      ? 'No packages match these filters'
      : 'No packages yet — Create one';
    el.innerHTML = `<div class="empty"><div class="ic">🕋</div><div class="tx">${message}</div>
      ${filtered ? '<button class="btn btn-secondary btn-sm" onclick="resetPackageFilters()">Reset filters</button>' : ''}</div>`;
    return;
  }

  el.innerHTML = `<div class="pkg-list">` + list.map(p => {
    const cls = (p.status || 'draft').toLowerCase().replace(/\s+/g, '-');
    const ownerName = getPackageSalesOwnerName(p);
    const isMe = getPackageSalesOwnerId(p) === window.firebaseAuth?.currentUser?.uid;

    return `<div class="pkg-row" onclick="viewPackage(${p.id})">
      <span class="pkg-row-dot ${cls}"></span>
      <div class="pkg-row-info">
        <h4>${esc(p.name) || 'Untitled'}${p.refNo ? `<span class="ref-no">${esc(p.refNo)}</span>` : ''}</h4>
        <div class="meta">
          ${ownerName ? `<span style="color:${isMe ? 'var(--primary)' : 'var(--blue)'};font-weight:700">🎯 Sales: ${esc(ownerName)}${isMe ? ' (You)' : ''}</span>` : ''}
          <span>${p.packageKind === 'vacation' ? '🏖️ Vacation' : '🕋 Umrah'}${p.type ? ` · ${esc(p.type)}` : ''}</span>
          <span>📅 ${p.checkIn || p.start || '—'} → ${p.checkOut || p.end || '—'}</span>
          <span>${p.nights || 0}N / ${p.days || 0}D</span>
          <span>${p.paxAdult || 0}A ${p.paxChild || 0}C</span>
        </div>
      </div>
      <span class="pkg-row-badge ${cls}">${esc(p.status || 'Draft')}</span>
      <span class="pkg-row-price">${fmt(p.grandTotal)}</span>
      ${canEditPackages ? `<div style="display:flex;gap:4px;flex-shrink:0" onclick="event.stopPropagation()">
        <button class="btn btn-sm btn-ghost btn-icon" onclick="duplicatePackage(${p.id})">📋</button>
        <button class="btn btn-sm btn-ghost btn-icon" onclick="editPackage(${p.id})">✏️</button>
        <button class="btn btn-sm btn-ghost btn-icon" onclick="deletePackage(${p.id})">🗑️</button>
      </div>` : ''}
    </div>`;
  }).join('') + `</div>`;
}

/* ==================== DELETE ==================== */
function deletePackage(id) {
  if (typeof canDo === 'function' && !canDo('canDeletePackage')) {
    toast('You do not have permission to delete packages.', 'error');
    return;
  }
  const p = STORE.packages.find(x => x.id === id);
  if (!p) return;
  confirmDelete(`Delete package "${p.name}"?`, async () => {
    const idx = STORE.packages.findIndex(x => x.id === id);
    if (idx < 0) return;
    STORE.packages.splice(idx, 1);
    await dbDelete(STORES.packages, id);
    if (typeof recordAuditEvent === 'function') {
      recordAuditEvent('package_deleted', 'package', id, `Deleted package ${p.name || id}`);
    }
    STORE.packages = await dbGetAll(STORES.packages);
    renderPackages();
    if (typeof renderDashboard === 'function') renderDashboard();
    if (typeof renderAccounts === 'function') renderAccounts();
    updateSidebarBadges();
    if (typeof addNotification === 'function') {
      addNotification({
        type: 'package_delete',
        icon: '🗑️',
        message: `🗑️ Package deleted: <b>${esc(p.name)}</b>`,
        link: 'packages'
      });
    }
    toast('Package deleted', 'warning');
  });
}

/* ==================== DUPLICATE ==================== */
function duplicatePackage(id) {
  if (typeof canDo === 'function' && !canDo('canEditPackage')) {
    toast('You do not have permission to duplicate packages.', 'error');
    return;
  }
  const p = STORE.packages.find(x => x.id === id);
  if (!p) return;
  if (!confirm(`Duplicate "${p.name}"?`)) return;

  const copy = JSON.parse(JSON.stringify(p));
  copy.id = Date.now();
  copy.name = (p.name || 'Package') + ' (Copy)';
  copy.status = 'Draft';
  copy.salesOwnerId = window.firebaseAuth?.currentUser?.uid || p.salesOwnerId || p.userId || '';
  copy.customerId = null;
  copy.customerName = '';
  copy.customerPhone = '';
  copy.customerPassport = '';
  copy.customerEmail = '';
  copy.createdAt = Date.now();
  copy.updatedAt = Date.now();
  copy.statusHistory = [{ from: '', to: 'Draft', changedAt: copy.createdAt, changedBy: window.firebaseAuth?.currentUser?.uid || '' }];

  const cu = window.firebaseAuth?.currentUser;
  if (cu) copy.userId = cu.uid;

  generateQuotationRef().then(refNo => {
    copy.refNo = refNo;
    dbSave(STORES.packages, copy).then(async () => {
      STORE.packages = await dbGetAll(STORES.packages);
      renderPackages();
      if (typeof renderDashboard === 'function') renderDashboard();
      if (typeof renderAccounts === 'function') renderAccounts();
      updateSidebarBadges();
      toast('✅ Package duplicated');
    }).catch(e => toast('Failed: ' + e.message, 'error'));
  });
}

/* ==================== VIEW PACKAGE MODAL ==================== */
function getPackageVendorPaymentSummary(packageId) {
  let totalPaid = 0;
  const byCategory = {};
  STORE.vendors.forEach(vendor => {
    (vendor.payments || []).forEach(payment => {
      if (String(payment.packageId) !== String(packageId)) return;
      const amount = Number(payment.amount || 0);
      if (!Number.isFinite(amount)) return;
      totalPaid += amount;
      const category = String(payment.category || '').trim().toLowerCase();
      if (category) byCategory[category] = (byCategory[category] || 0) + amount;
    });
  });
  return { totalPaid, byCategory };
}

async function viewPackage(id) {
  const p = STORE.packages.find(x => x.id === id);
  if (!p) return;
  const canEdit = typeof canDo !== 'function' || canDo('canEditPackage');
  const canDelete = typeof canDo !== 'function' || canDo('canDeletePackage');
  const canRecordPayment = typeof canDo !== 'function' || canDo('canAddPayment');
  currentViewPackageId = id;
  const paymentCustomer = STORE.customers.find(customer =>
    String(customer.id) === String(p.customerId)
  ) || STORE.customers.find(customer =>
    p.customerPhone && String(customer.phone || '') === String(p.customerPhone)
  );

  const paxTotal = (p.paxAdult || 0) + (p.paxChild || 0);
  const visaPaxTotal = Number(p.paxAdult || 0) + Number(p.paxChild || 0) + Number(p.paxInfant || 0);
  const cls = (p.status || 'draft').toLowerCase().replace(/\s+/g, '-');
  const ownerName = getPackageOwnerName(p);
  const salesOwnerName = getPackageSalesOwnerName(p);

  const sec = (title, items, renderer, id = '', collapsible = false) => {
    const idAttr = id ? ` id="${id}"` : '';
    const content = items.length
      ? items.map(renderer).join('')
      : '<div style="color:var(--text-3);font-size:12px;padding:8px">None</div>';
    return collapsible
      ? `<details${idAttr} class="package-content-disclosure"><summary>${title}<span>Show details</span></summary><div class="package-content-disclosure-body">${content}</div></details>`
      : `<div${idAttr} style="margin-bottom:20px"><h4 style="font-size:12px;font-weight:800;color:var(--text-2);margin-bottom:10px;text-transform:uppercase;letter-spacing:1.2px">${title}</h4>${content}</div>`;
  };

  /* Hotel card renderer */
  const hotelCard = async (h, cityName) => {
    // ⭐ এরর ফিক্স: cityName যেন অবশ্যই স্ট্রিং হয়
    const safeCityName = String(cityName || 'Makkah'); 

    let imgHtml = '';
    if (h.imageIds && h.imageIds.length) {
      const imgData = await getImageDataURL(h.imageIds[0]);
      if (imgData) imgHtml = `<img src="${imgData}" style="width:70px;height:70px;border-radius:10px;object-fit:cover;flex-shrink:0">`;
    }
    const rooms = h.rooms || [];
    
    // ⭐ মোট ভেন্ডর কস্ট এবং সেল ক্যালকুলেশন
    const hotelVendorTotal = rooms.reduce((s, r) => {
      const vRate = r.vendorRate !== undefined ? r.vendorRate : getHotelVendorRate(h.hotelId || h.id, safeCityName, r.type);
      const paxInRoom = (r.adults || 0) + (r.children || 0);
      const vendorMealRate = getHotelVendorMealRate(safeCityName.toLowerCase(), h, r.meal);
      const vendorMealPerNight = vendorMealRate * paxInRoom;
      return s + ((vRate + vendorMealPerNight) * (r.nights || 0));
    }, 0);

    const hotelSellTotal = rooms.reduce((s, r) => {
      const paxInRoom = (r.adults || 0) + (r.children || 0);
      const mealPerNight = (r.mealRate || 0) * paxInRoom;
      return s + (((r.rate || 0) + mealPerNight) * (r.nights || 0));
    }, 0);
    
    const hotelProfit = hotelSellTotal - hotelVendorTotal;

    // রুম রেন্ডারিং
    const roomsHtml = rooms.length ? rooms.map((r, ri) => {
      const paxInRoom = (r.adults || 0) + (r.children || 0);
      const mealPerNight = (r.mealRate || 0) * paxInRoom;
      
      // ⭐ ডাইনামিক ভ্যালু
      const vRate = r.vendorRate !== undefined ? r.vendorRate : getHotelVendorRate(h.hotelId || h.id, safeCityName, r.type);
      const vendorMealRate = getHotelVendorMealRate(safeCityName.toLowerCase(), h, r.meal);
      const vendorMealPerNight = vendorMealRate * paxInRoom;
      const sellRate = r.rate || 0;
      
      const vTotal = (vRate + vendorMealPerNight) * (r.nights || 0);
      const sTotal = (sellRate + mealPerNight) * (r.nights || 0);
      const profit = sTotal - vTotal;

      const mealLabel = {
        room_only: 'Room Only',
        breakfast: '🍳 Breakfast',
        half_board: '🍱 Half Board',
        full_board: '🍽️ Full Board'
      }[r.meal] || 'Room Only';

      return `<div style="padding:10px;background:var(--card);border-radius:8px;margin-top:6px;border:1px solid var(--border)">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;margin-bottom:6px">
          <span><b>Room ${ri + 1}</b> · ${(r.type || 'double').toUpperCase()} · ${r.adults}A${r.children ? '+' + r.children + 'C' : ''} · ${r.nights}N · ${mealLabel}</span>
          <b style="color:var(--primary);font-size:13px">${fmt(sTotal)}</b>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;padding-top:6px;border-top:1px dashed var(--border-2);font-size:10.5px;text-align:center">
          <div>
            <div style="color:var(--blue);font-weight:800;text-transform:uppercase">Vendor Cost</div>
            <div style="font-weight:900;color:var(--blue);margin-top:2px">${vRate > 0 ? fmt(vTotal) : 'No vendor'}</div>
          </div>
          <div>
            <div style="color:var(--primary);font-weight:800;text-transform:uppercase">Sell Price</div>
            <div style="font-weight:900;color:var(--primary);margin-top:2px">${fmt(sTotal)}</div>
          </div>
          <div>
            <div style="color:${profit >= 0 ? 'var(--green)' : 'var(--red)'};font-weight:800;text-transform:uppercase">Profit</div>
            <div style="font-weight:900;color:${profit >= 0 ? 'var(--green)' : 'var(--red)'};margin-top:2px">${profit >= 0 ? '+' : ''}${fmt(profit)}</div>
          </div>
        </div>
      </div>`;
    }).join('') : '<div style="font-size:11px;color:var(--text-3);margin-top:4px">No rooms</div>';

    return `<div style="padding:14px;background:var(--bg-2);border-radius:10px;margin-bottom:8px">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:6px">
        ${imgHtml || '<div style="width:70px;height:70px;border-radius:10px;background:var(--primary-bg);display:flex;align-items:center;justify-content:center;font-size:26px;flex-shrink:0">🕌</div>'}
        <div style="flex:1">
          <div style="font-weight:700;font-size:14px">${esc(h.name) || '—'}</div>
          <div style="font-size:11.5px;color:var(--text-3);margin-top:2px">📍 ${esc(h.distance) || '—'} · ${'⭐'.repeat(parseInt(h.star) || 0)}</div>
          ${h.checkIn ? `<div style="font-size:11px;color:var(--blue);margin-top:2px">📅 ${h.checkIn} → ${h.checkOut}</div>` : ''}
        </div>
        <div style="text-align:right">
          <div style="font-weight:800;color:var(--primary);font-size:15px">${fmt(hotelSellTotal)}</div>
          <div style="font-size:10px;font-weight:700;color:${hotelProfit >= 0 ? 'var(--green)' : 'var(--red)'}">Profit: ${fmt(hotelProfit)}</div>
        </div>
      </div>
      ${roomsHtml}
    </div>`;
  };

  const simpleRow = (icon, title, sub, amount) =>
    `<div style="padding:12px 14px;background:var(--bg-2);border-radius:10px;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;gap:12px"><div><div style="font-weight:700;font-size:13px">${icon} ${esc(title)}</div>${sub ? `<div style="font-size:11px;color:var(--text-3);margin-top:2px">${esc(sub)}</div>` : ''}</div><div style="font-weight:800;color:var(--primary);font-size:14px">${fmt(amount)}</div></div>`;

  /* ⭐ Flight row — Net vs Sell + Profit */
  const flightRow = (f) => {
    const isRound = f.tripType === 'round_trip';
    const paxAdult = Number(p.paxAdult || 0);
    const paxChild = Number(p.paxChild || 0);
    const paxInfant = Number(p.paxInfant || 0);
    const sellTotal = Number(f.totalSell || (
      Number(f.fareAdult || f.fare || 0) * paxAdult +
      Number(f.fareChild || 0) * paxChild +
      Number(f.fareInfant || 0) * paxInfant
    ));
    const netTotal = f.vendorCostExplicit
      ? Number(f.totalNet || 0)
      : Number(f.totalNet || (
        Number(f.costAdult || f.netPrice || f.fareAdult || f.fare || 0) * paxAdult +
        Number(f.costChild || f.fareChild || 0) * paxChild +
        Number(f.costInfant || f.fareInfant || 0) * paxInfant
      ));
    const profit = sellTotal - netTotal;

    return `<div style="padding:12px 14px;background:var(--bg-2);border-radius:10px;margin-bottom:6px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:8px">
        <div>
          <div style="font-weight:700;font-size:13px">✈ ${esc(f.from)} ${isRound ? '⇄' : '→'} ${esc(f.to)}</div>
          <div style="font-size:11px;color:var(--text-3);margin-top:2px">${esc(f.airline || '')} · ${isRound ? 'Round Trip' : 'One Way'}</div>
        </div>
        <div style="font-weight:800;color:var(--primary);font-size:14px">${fmt(sellTotal)}</div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;padding-top:8px;border-top:1px dashed var(--border-2)">
        <div style="text-align:center">
          <div style="font-size:9.5px;color:var(--blue);font-weight:800;text-transform:uppercase">Net (Vendor)</div>
          <div style="font-size:13px;font-weight:900;color:var(--blue);margin-top:2px">${fmt(netTotal)}</div>
        </div>
        <div style="text-align:center">
          <div style="font-size:9.5px;color:var(--primary);font-weight:800;text-transform:uppercase">Sell</div>
          <div style="font-size:13px;font-weight:900;color:var(--primary);margin-top:2px">${fmt(sellTotal)}</div>
        </div>
        <div style="text-align:center">
          <div style="font-size:9.5px;color:${profit >= 0 ? 'var(--green)' : 'var(--red)'};font-weight:800;text-transform:uppercase">Profit</div>
          <div style="font-size:13px;font-weight:900;color:${profit >= 0 ? 'var(--green)' : 'var(--red)'};margin-top:2px">${profit >= 0 ? '+' : ''}${fmt(profit)}</div>
        </div>
      </div>
    </div>`;
  };

  const transportRow = (t) => {
    const isPerVehicle = t.priceType === 'per_vehicle';
    const cap = VEHICLE_CAPACITY[t.vehicle] || t.capacity || 0;

    let multiplier = 1;
    if (isPerVehicle) {
      const required = cap > 0 ? Math.ceil(paxTotal / cap) : 1;
      multiplier = Math.max(1, Number(t.vehicleCount || 1), required);
    } else {
      multiplier = Math.max(1, paxTotal);
    }

    const sellPer = Number(t.sellPrice !== undefined ? t.sellPrice : (t.price || 0));
    const vendorPer = Number(t.vendorCost !== undefined ? t.vendorCost : (t.price || 0));
    const sellTotal = sellPer * multiplier;
    const vendorTotal = vendorPer * multiplier;
    const profit = sellTotal - vendorTotal;

    const sub = isPerVehicle
      ? `${t.vehicle} (${cap} seats) × ${multiplier} vehicle`
      : `${multiplier} pax`;

    return `<div style="padding:12px 14px;background:var(--bg-2);border-radius:10px;margin-bottom:6px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:8px">
        <div>
          <div style="font-weight:700;font-size:13px">▣ ${esc(t.from)} → ${esc(t.to)}</div>
          <div style="font-size:11px;color:var(--text-3);margin-top:2px">${esc(sub)}</div>
        </div>
        <div style="font-weight:800;color:var(--primary);font-size:14px">${fmt(sellTotal)}</div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;padding-top:8px;border-top:1px dashed var(--border-2)">
        <div style="text-align:center">
          <div style="font-size:9.5px;color:var(--blue);font-weight:800;text-transform:uppercase">Vendor Cost</div>
          <div style="font-size:13px;font-weight:900;color:var(--blue);margin-top:2px">${fmt(vendorTotal)}</div>
        </div>
        <div style="text-align:center">
          <div style="font-size:9.5px;color:var(--primary);font-weight:800;text-transform:uppercase">Sell Price</div>
          <div style="font-size:13px;font-weight:900;color:var(--primary);margin-top:2px">${fmt(sellTotal)}</div>
        </div>
        <div style="text-align:center">
          <div style="font-size:9.5px;color:${profit >= 0 ? 'var(--green)' : 'var(--red)'};font-weight:800;text-transform:uppercase">Profit</div>
          <div style="font-size:13px;font-weight:900;color:${profit >= 0 ? 'var(--green)' : 'var(--red)'};margin-top:2px">${profit >= 0 ? '+' : ''}${fmt(profit)}</div>
        </div>
      </div>
    </div>`;
  };

  /* Itinerary */
  const itineraryHtml = (() => {
    const seen = new Set();
    const uniqueItems = [];
    (p.itinerary || []).forEach(it => {
      const key = `${it.day}-${it.title || ''}-${it.description || ''}`;
      if (!seen.has(key)) { seen.add(key); uniqueItems.push(it); }
    });
    const maxDays = p.days || uniqueItems.length;
    const capped = uniqueItems.slice(0, maxDays);

    if (!capped.length) return '<div style="color:var(--text-3);font-size:12px;padding:8px">No itinerary</div>';

    return capped.map((it) => {
      const cityKey = (it.city || 'makkah').toLowerCase();
      const badge = it.city
        ? `<span style="font-size:9px;font-weight:800;padding:2px 6px;border-radius:4px;background:${cityKey === 'makkah' ? 'var(--primary-bg)' : cityKey === 'madinah' ? 'var(--green-bg)' : 'var(--blue-bg)'};color:${cityKey === 'makkah' ? 'var(--primary)' : cityKey === 'madinah' ? 'var(--green)' : 'var(--blue)'};margin-left:6px">${cityKey.toUpperCase()}</span>`
        : '';
      return `<div style="padding:12px 14px;background:var(--bg-2);border-radius:10px;margin-bottom:6px;display:flex;gap:12px;align-items:flex-start"><div style="width:44px;height:44px;border-radius:10px;background:linear-gradient(135deg,var(--primary),var(--primary-dark));color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;font-weight:900;font-size:11px;flex-shrink:0">D${it.day}<small style="font-size:8px;opacity:.9">DAY</small></div><div style="flex:1"><div style="font-weight:700;font-size:13px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">${esc(it.title) || 'Day ' + it.day} ${badge}</div>${it.description ? `<div style="font-size:11.5px;color:var(--text-2);margin-top:4px;line-height:1.6;white-space:pre-wrap">${esc(it.description)}</div>` : ''}</div></div>`;
    }).join('');
  })();

  const viewInclusions = dedupeTextItems(p.inclusions || []);
  const viewExclusions = dedupeTextItems(p.exclusions || []);
  const inclusionsHtml = viewInclusions.length
    ? `<ul style="list-style:none;padding:0">${viewInclusions.map(it => `<li style="padding:4px 0 4px 20px;position:relative;font-size:12.5px;color:var(--text-2)"><span style="position:absolute;left:0;color:var(--green);font-weight:800">✓</span>${esc(it.text)}</li>`).join('')}</ul>`
    : '<div style="color:var(--text-3);font-size:12px;padding:8px">None</div>';
  const exclusionsHtml = viewExclusions.length
    ? `<ul style="list-style:none;padding:0">${viewExclusions.map(it => `<li style="padding:4px 0 4px 20px;position:relative;font-size:12.5px;color:var(--text-2)"><span style="position:absolute;left:0;color:var(--red);font-weight:800">✕</span>${esc(it.text)}</li>`).join('')}</ul>`
    : '<div style="color:var(--text-3);font-size:12px;padding:8px">None</div>';

  /* Hotel cards */
  let makkahRowsHtml = '', madinahRowsHtml = '';
  // ⭐ এখানে 'Makkah' এবং 'Madinah' স্ট্রিং হিসেবে পাস করা হয়েছে
  for (const h of (p.makkahHotels || [])) {
    const city = p.packageKind === 'vacation' ? (h.city || p.destinationCity || 'Vacation') : 'Makkah';
    makkahRowsHtml += await hotelCard(h, city);
  }
  for (const h of (p.madinahHotels || [])) madinahRowsHtml += await hotelCard(h, 'Madinah');
  const staySectionsHtml = p.packageKind === 'vacation'
    ? (makkahRowsHtml ? sec(`🏨 ${esc(p.destinationCity || 'Vacation')} Hotels`, [1], () => makkahRowsHtml, 'packageVacationHotels') : '')
    : normalizeHotelStayOrder(p.hotelStayOrder).map(city =>
      city === 'madinah'
        ? (madinahRowsHtml ? sec('🕌 Madinah Hotels', [1], () => madinahRowsHtml, 'packageMadinahHotels') : '')
        : (makkahRowsHtml ? sec('🕌 Makkah Hotels', [1], () => makkahRowsHtml, 'packageMakkahHotels') : '')
    ).join('');

  /* Vendor payments */
  const { totalPaid: vendorPaidForPkg, byCategory: vendorPaymentsByCategory } =
    getPackageVendorPaymentSummary(p.id);

  /* Customer payments */
  const customerPaidForPkg = getPackagePaid(p);

  const customerDue = Math.max(0, (p.grandTotal || 0) - customerPaidForPkg);
  const vendorDuePkg = Math.max(0, (p.totalVendorCost || 0) - vendorPaidForPkg);
  const installmentBalances = p.packageKind === 'vacation' && typeof getVacationInstallmentBalances === 'function'
    ? getVacationInstallmentBalances(p)
    : [];
  const installmentScheduleHtml = installmentBalances.length
    ? `<div class="vendor-allocation-card" style="margin-top:16px"><h4>📅 Installment Schedule</h4><div class="table-wrap"><table>
      <thead><tr><th>Installment</th><th>Due date</th><th>Amount</th><th>Paid</th><th>Remaining</th></tr></thead>
      <tbody>${installmentBalances.map(item => `<tr><td>${esc(item.label || 'Installment')}</td><td>${esc(item.dueDate || '—')}</td><td>${fmt(item.amount)}</td><td style="color:var(--green)">${fmt(item.paid)}</td><td style="color:${item.remaining > 0 ? 'var(--red)' : 'var(--green)'}">${fmt(item.remaining)}</td></tr>`).join('')}</tbody>
    </table></div></div>`
    : '';

  const hotelVendorBreakdown = renderHotelVendorBreakdown(p);

  /* Vendor payments by category */
  const hotelCost = p.vendorHotelCost || 0;
  const hotelPaid = vendorPaymentsByCategory.hotel || 0;
  const flightCost = p.vendorFlightCost || 0;
  const flightPaid = vendorPaymentsByCategory.flight || 0;
  const transportCost = p.vendorTransportCost || 0;
  const transportPaid = vendorPaymentsByCategory.transport || 0;
  const visaCost = p.vendorVisaCost || 0;
  const visaPaid = vendorPaymentsByCategory.visa || 0;
  const serviceCost = p.vendorServiceCost || 0;
  const servicePaid = vendorPaymentsByCategory.service || 0;
  const ziyarahCost = p.vendorZiyarahCost || 0;
  const ziyarahPaid = vendorPaymentsByCategory.ziyarah || 0;

  const totalCost = hotelCost + flightCost + transportCost + visaCost + serviceCost + ziyarahCost;
  const totalPaid = hotelPaid + flightPaid + transportPaid + visaPaid + servicePaid + ziyarahPaid;
  const totalDue = Math.max(0, totalCost - totalPaid);
  const nextVendorPaymentCategory = [
    { category: 'hotel', cost: hotelCost, paid: hotelPaid },
    { category: 'flight', cost: flightCost, paid: flightPaid },
    { category: 'transport', cost: transportCost, paid: transportPaid },
    { category: 'visa', cost: visaCost, paid: visaPaid },
    { category: 'service', cost: serviceCost, paid: servicePaid },
    { category: 'ziyarah', cost: ziyarahCost, paid: ziyarahPaid }
  ].find(item => Number(item.cost || 0) > Number(item.paid || 0))?.category || '';
  const customerPaidProgress = Number(p.grandTotal) > 0
    ? Math.min(100, Math.max(0, customerPaidForPkg / Number(p.grandTotal) * 100))
    : 0;
  const vendorPaidProgress = totalCost > 0
    ? Math.min(100, Math.max(0, totalPaid / totalCost * 100))
    : 0;

  /* ⭐ Helper: render one category card */
  const renderVendorCategory = (icon, label, category, cost, paid) => {
    const due = Math.max(0, cost - paid);
    const isPaidFull = cost > 0 && due === 0;
    const isPending = cost > 0 && paid === 0;
    const isPartial = cost > 0 && paid > 0 && due > 0;

    let borderColor = 'var(--border)';
    if (isPaidFull) borderColor = 'var(--green)';
    else if (isPartial) borderColor = 'var(--amber)';
    else if (isPending) borderColor = 'var(--red)';

    return `
      <div style="padding:12px 14px;background:var(--card);border:1.5px solid ${borderColor};border-radius:12px;transition:all .15s;cursor:pointer"
           onclick="openVendorPaymentModal(${p.id}, '${category}')"
           onmouseover="this.style.transform='translateY(-2px)';this.style.boxShadow='0 6px 16px rgba(0,0,0,.08)'"
           onmouseout="this.style.transform='translateY(0)';this.style.boxShadow='none'">

        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
          <div style="font-size:12.5px;font-weight:800;display:flex;align-items:center;gap:6px">
            <span>${icon}</span>
            <span>${label}</span>
          </div>
          ${isPaidFull ? '<span style="font-size:9px;font-weight:800;padding:2px 7px;border-radius:20px;background:var(--green-bg);color:var(--green);text-transform:uppercase">✓ Paid</span>' : ''}
          ${isPending ? '<span style="font-size:9px;font-weight:800;padding:2px 7px;border-radius:20px;background:var(--red-bg);color:var(--red);text-transform:uppercase">⏳ Pending</span>' : ''}
          ${isPartial ? '<span style="font-size:9px;font-weight:800;padding:2px 7px;border-radius:20px;background:var(--amber-bg);color:#b45309;text-transform:uppercase">◐ Partial</span>' : ''}
        </div>

        <div style="display:flex;flex-direction:column;gap:4px;font-size:11px">
          <div style="display:flex;justify-content:space-between">
            <span style="color:var(--text-3);font-weight:600">Cost</span>
            <span style="font-weight:800;color:var(--blue)">${fmt(cost)}</span>
          </div>
          <div style="display:flex;justify-content:space-between">
            <span style="color:var(--text-3);font-weight:600">Paid</span>
            <span style="font-weight:800;color:var(--green)">${fmt(paid)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;padding-top:4px;border-top:1px dashed var(--border-2)">
            <span style="color:var(--text-3);font-weight:700">Due</span>
            <span style="font-weight:900;color:${due > 0 ? 'var(--red)' : 'var(--green)'}">${fmt(due)}</span>
          </div>
        </div>
      </div>
    `;
  };

  /* ⭐ Vendor Payments Section — Flight excluded */
  const vendorCostButtons = `
    <div class="package-payment-panel" id="packagePaymentSummary">
      <div class="package-payment-panel-head">
        <h4>💸 Payment Summary</h4>
        <span>Customer collection and vendor payments are shown separately</span>
      </div>
      <div class="package-financial-summaries">
        <section class="package-financial-summary package-customer-summary">
          <h5>👤 Customer</h5>
          <div class="package-summary-values">
            <div><span>Total sell</span><strong>${fmt(p.grandTotal || 0)}</strong></div>
            <div><span>Paid</span><strong>${fmt(customerPaidForPkg)}</strong></div>
            <div><span>Due</span><strong class="${customerDue > 0 ? 'is-due' : 'is-clear'}">${fmt(customerDue)}</strong></div>
          </div>
          <div class="package-summary-progress">
            <div class="package-summary-progress-track" role="progressbar" aria-label="Customer payment progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(customerPaidProgress)}">
              <span style="width:${customerPaidProgress}%"></span>
            </div>
            <small>${Math.round(customerPaidProgress)}% received</small>
          </div>
          ${paymentCustomer ? `<button type="button" class="btn btn-primary btn-sm package-summary-action" onclick="openPaymentModal('customer', ${Number(paymentCustomer.id)}, ${Number(p.id)})">💰 Record Collection</button>` : ''}
        </section>
        <section class="package-financial-summary package-vendor-summary">
          <h5>🏢 Vendor</h5>
          <div class="package-summary-values">
            <div><span>Total cost</span><strong>${fmt(totalCost)}</strong></div>
            <div><span>Paid</span><strong>${fmt(totalPaid)}</strong></div>
            <div><span>Due</span><strong class="${totalDue > 0 ? 'is-due' : 'is-clear'}">${fmt(totalDue)}</strong></div>
          </div>
          <div class="package-summary-progress">
            <div class="package-summary-progress-track" role="progressbar" aria-label="Vendor payment progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(vendorPaidProgress)}">
              <span style="width:${vendorPaidProgress}%"></span>
            </div>
            <small>${Math.round(vendorPaidProgress)}% paid</small>
          </div>
          <button type="button" class="btn btn-sm package-summary-action ${nextVendorPaymentCategory ? 'package-vendor-pay-action' : 'btn-secondary'}" ${nextVendorPaymentCategory
            ? `onclick="openVendorPaymentModal(${Number(p.id)}, '${nextVendorPaymentCategory}')"`
            : 'disabled'}>${nextVendorPaymentCategory ? '💸 Pay Vendor' : '✓ Vendor Costs Paid'}</button>
        </section>
      </div>
      <details class="package-vendor-categories" open>
        <summary><span>Vendor payment categories</span><small>Choose a category to record payment</small></summary>
        <div class="package-vendor-category-grid">
          ${renderVendorCategory('🕌', 'Hotel', 'hotel', hotelCost, hotelPaid)}
          ${renderVendorCategory('✈', 'Flight', 'flight', flightCost, flightPaid)}
          ${renderVendorCategory('▣', 'Transport', 'transport', transportCost, transportPaid)}
          ${renderVendorCategory('▤', 'Visa', 'visa', visaCost, visaPaid)}
          ${renderVendorCategory('▦', 'Service', 'service', serviceCost, servicePaid)}
          ${renderVendorCategory('★', 'Ziyarah', 'ziyarah', ziyarahCost, ziyarahPaid)}
        </div>
      </details>
    </div>
  `;

  const html = `<div class="modal-bg act">
    <div class="modal wide package-details-modal">
      <div class="modal-head">
        <h2>${p.packageKind === 'vacation' ? '🏖️' : '🕋'} Package Details ${p.refNo ? `<span style="font-size:11px;color:var(--text-3);font-weight:600;margin-left:8px">${esc(p.refNo)}</span>` : ''}</h2>
        <button class="close-btn" onclick="this.closest('.modal-bg').remove()">✕</button>
      </div>
      <div class="modal-body">
        <div class="package-sticky-financial-summary" aria-label="Payment summary">
          <div><span>Customer paid</span><strong>${fmt(customerPaidForPkg)}</strong></div>
          <div><span>Customer due</span><strong class="${customerDue > 0 ? 'is-due' : 'is-clear'}">${fmt(customerDue)}</strong></div>
          <div><span>Vendor paid</span><strong>${fmt(totalPaid)}</strong></div>
          <div><span>Vendor due</span><strong class="${totalDue > 0 ? 'is-due' : 'is-clear'}">${fmt(totalDue)}</strong></div>
        </div>
        <div style="padding:20px;background:linear-gradient(135deg,var(--primary-bg),var(--card));border-radius:14px;margin-bottom:20px;border:1px solid var(--primary-light)">
          <h3 style="font-size:20px;font-weight:800;margin-bottom:8px">${esc(p.name)}</h3>
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
            <span class="pill ${cls}"><span class="dot"></span>${esc(p.status || 'Draft')}</span>
            <span style="font-size:12px;color:var(--text-2)">📅 ${p.checkIn || p.start || '—'} → ${p.checkOut || p.end || '—'}</span>
            <span style="font-size:12px;color:var(--text-2)">📆 ${p.nights || 0}N / ${p.days || 0}D</span>
            <span style="font-size:12px;color:var(--text-2)">👥 ${p.paxAdult || 0}A ${p.paxChild || 0}C</span>
            ${p.packageKind === 'vacation' ? `<span style="font-size:12px;color:var(--text-2)">📍 ${esc(p.destinationCity || '')}, ${esc(p.destinationCountry || '')}</span>` : ''}
          </div>
          ${ownerName ? `<div style="font-size:12.5px;color:var(--primary);font-weight:700;margin-top:10px">👤 Created by: ${esc(ownerName)}</div>` : ''}
          ${salesOwnerName ? `<div style="font-size:12.5px;color:var(--blue);font-weight:700;margin-top:6px">🎯 Sales owner: ${esc(salesOwnerName)}</div>` : ''}
          <div style="font-size:12.5px;color:var(--text-2);margin-top:6px">👤 Customer: <b>${esc(p.customerName)}</b>${p.customerPhone ? ' · 📞 ' + esc(p.customerPhone) : ''}</div>
        </div>

        <nav class="package-section-nav" aria-label="Package sections">
          <button type="button" onclick="jumpToPackageSection('packagePaymentSummary')">💰 Summary</button>
          <button type="button" onclick="jumpToPackageSection('packageHotelAllocation')">🏨 Hotels</button>
          <button type="button" onclick="jumpToPackageSection('packageItinerary')">📅 Itinerary</button>
          <button type="button" onclick="jumpToPackageSection('packageInclusions')">✅ Inclusions</button>
          <button type="button" onclick="jumpToPackageSection('packageExclusions')">✕ Exclusions</button>
        </nav>

        ${hotelVendorBreakdown}
        ${vendorCostButtons}

        ${staySectionsHtml}
        ${installmentScheduleHtml}
        ${(p.ziyarahTransport && p.ziyarahTransport.length) ? sec('★ Ziyarah Transport', p.ziyarahTransport, t => simpleRow('🚐', t.name || 'Ziyarah', CAR_SEATERS[t.car]?.label || t.car, (Number(t.sellPrice ?? t.price) || 0) * (t.cars || 1))) : ''}
        ${sec('Flights', p.flights || [], flightRow)}
        ${sec('▣ Transports', p.transports || [], transportRow)}
        ${sec('Visa', p.visas || [], v => simpleRow('▤', v.name, '', Number(v.priceAdult || v.price || 0) * visaPaxTotal))}
        ${sec('Services', p.services || [], s => simpleRow('▦', s.name, [s.kind, s.priceType === 'per_person' ? 'Per person' : 'Per group'].filter(Boolean).join(' · '), (s.price || 0) * (s.priceType === 'per_group' ? 1 : paxTotal)))}
        ${sec('📅 Itinerary', itineraryHtml ? [1] : [], () => itineraryHtml, 'packageItinerary', true)}
        ${sec('✅ Inclusions', inclusionsHtml ? [1] : [], () => inclusionsHtml, 'packageInclusions', true)}
        ${sec('✕ Exclusions', exclusionsHtml ? [1] : [], () => exclusionsHtml, 'packageExclusions', true)}
        ${renderPackageTripChecklist(p)}
        ${renderPackageActivityTimeline(p, paymentCustomer)}

        <div style="padding:20px;background:var(--bg-2);border-radius:14px;margin-top:16px;border:1px solid var(--border);display:none" id="adminCostSection">
          <div style="display:flex;justify-content:space-between;padding:6px 0;font-size:13px;color:var(--text-2)"><span>Customer Sell (Sub Total)</span><span style="font-weight:700;color:var(--text)">${fmt(p.subTotal)}</span></div>
          <div style="display:flex;justify-content:space-between;padding:6px 0;font-size:13px;color:var(--text-2)"><span>Vendor Cost</span><span style="font-weight:700;color:var(--blue)">${fmt(p.totalVendorCost || 0)}</span></div>
          <div style="display:flex;justify-content:space-between;padding:6px 0;font-size:13px;color:var(--text-2)"><span>VAT (${p.vatPercent || 0}%)</span><span style="font-weight:700;color:var(--amber)">${fmt(p.vatAmount || 0)}</span></div>
          <div style="display:flex;justify-content:space-between;padding:6px 0;font-size:13px;color:var(--text-2)"><span>Service Fee</span><span style="font-weight:700">${fmt(p.serviceFeeAmount || 0)}</span></div>
          <div style="display:flex;justify-content:space-between;padding:6px 0;font-size:13px;color:var(--text-2)"><span>Discount</span><span style="font-weight:700;color:var(--red)">-${fmt(p.discountAmount || 0)}</span></div>
          <div style="display:flex;justify-content:space-between;padding:12px 0;font-size:16px;border-top:2px solid var(--border-2);margin-top:6px"><span style="font-weight:800">GRAND TOTAL</span><span style="font-weight:900;color:var(--primary);font-size:20px">${fmt(p.grandTotal)}</span></div>
          <div style="display:flex;justify-content:space-between;padding:6px 0;font-size:13px;color:var(--red)"><span>Customer Due</span><span style="font-weight:800">${fmt(customerDue)}</span></div>
          <div style="display:flex;justify-content:space-between;padding:6px 0;font-size:13px;color:var(--text-2)"><span>Profit</span><span style="font-weight:700;color:var(--green)">${fmt(p.actualProfit)}</span></div>
        </div>
      </div>
      <div class="modal-foot">
        <div class="left-actions">
          ${isAdmin() ? '<button class="btn btn-secondary btn-sm" onclick="toggleAdminCost()" id="toggleAdminBtn">👁️ Show Admin View</button>' : ''}
          ${canDelete ? '<button class="btn btn-danger" onclick="deletePackageFromView()">🗑️ Delete</button>' : ''}
        </div>
        <div class="right-actions">
          ${paymentCustomer && canRecordPayment ? `<button class="btn btn-secondary" onclick="openPaymentModal('customer', ${Number(paymentCustomer.id)}, ${Number(p.id)})">💰 Record Collection</button>` : ''}
          <button class="btn btn-secondary" onclick="sharePackageWhatsApp(${p.id})">📱 WhatsApp</button>
          <button class="btn btn-green" onclick="printQuotation(${p.id})">${p.packageKind === 'vacation' ? '📄 Quotation / PDF' : '🖨️ Quotation'}</button>
          ${canEdit ? `<button class="btn btn-primary" onclick="this.closest('.modal-bg').remove(); editPackage(${p.id})">✏️ Edit</button>` : ''}
        </div>
      </div>
    </div>
  </div>`;

  $('modalsContainer').insertAdjacentHTML('beforeend', html);

  /* ⭐ Force z-index for package modal (lower than payment modal) */
  const lastModal = $('modalsContainer').lastElementChild;
  if (lastModal) lastModal.style.zIndex = '9000';
}

/* ==================== ADMIN COST TOGGLE ==================== */
function jumpToPackageSection(id) {
  const target = document.getElementById(id);
  const modalBody = target?.closest('.package-details-modal .modal-body');
  if (!target || !modalBody) return;
  if (target.tagName === 'DETAILS' && target.classList.contains('package-content-disclosure')) {
    target.open = true;
  }

  const stickySummary = modalBody.querySelector('.package-sticky-financial-summary');
  const offset = stickySummary ? stickySummary.offsetHeight : 0;
  const top = modalBody.scrollTop
    + target.getBoundingClientRect().top
    - modalBody.getBoundingClientRect().top
    - offset
    - 8;
  modalBody.scrollTo({ top, behavior: 'smooth' });
}

function toggleAdminCost() {
  if (!isAdmin()) {
    toast('Admin view is only available to admins.', 'error');
    return;
  }
  const sec = $('adminCostSection');
  const btn = $('toggleAdminBtn');
  if (!sec) return;
  const isHidden = sec.style.display === 'none';
  sec.style.display = isHidden ? 'block' : 'none';
  if (btn) btn.textContent = isHidden ? '🙈 Hide Admin View' : '👁️ Show Admin View';
}

/* ==================== DELETE FROM VIEW ==================== */
function deletePackageFromView() {
  if (typeof canDo === 'function' && !canDo('canDeletePackage')) {
    toast('You do not have permission to delete packages.', 'error');
    return;
  }
  if (!currentViewPackageId) return;
  const id = currentViewPackageId;
  document.querySelectorAll('#modalsContainer .modal-bg').forEach(m => m.remove());
  closeModal('customerViewModal');
  deletePackage(id);
  currentViewPackageId = null; // ⭐ রিসেট করা হলো
}