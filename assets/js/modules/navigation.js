/* ============================================================
   UMRAH BUILDER — MODULES / NAVIGATION
   Page navigation + Sidebar badges + TITLES
   ============================================================ */

const TITLES = {
  dashboard: ['Welcome back, <span>Admin!</span>', 'Overview of your Umrah business'],
  analytics: ['Analytics', 'Financial summary & profit tracking'],
  packages: ['Packages', 'Manage all your travel packages'],
  followups: ['Follow-ups', 'Reminders & lead tracking'],
  makkah: ['Makkah Hotels', 'Premium hotels near Haram'],
  madinah: ['Madinah Hotels', 'Hotels near Masjid an-Nabawi'],
  vacationHotels: ['Vacation Hotels', 'Destination and city hotel catalog'],
  flights: ['Flights', 'Manage flight routes'],
  transports: ['Transport Routes', 'Vehicle options for pilgrims'],
  visas: ['Visa Types', 'Visa processing options'],
  ziyarah: ['Ziyarah Tours', 'Master data · Auto-inject into itinerary'],
  services: ['Other Services', 'Additional services'],
  customers: ['Customers', 'Customer database & payment tracking'],
  vendors: ['Vendors', 'Vendor directory & payments'],
  reports: ['📊 Reports', 'Business overview & analytics'],
  accounts: ['💼 Accounts & Expenses', 'Track income, expense & profit'],
  performance: ['📈 Employee Performance', 'Team productivity & ranking'],
  tasks: ['✅ Tasks & To-Do', 'Team workflow management'],
  documents: ['📁 Documents', 'Customer & employee files'],
  settings: ['Settings', 'Company & preferences']
};

function toggleMobileNav() {
  if (document.body.classList.contains('mobile-nav-open')) {
    closeMobileNav(true);
    return;
  }

  document.body.classList.add('mobile-nav-open');
  const toggle = document.getElementById('mobileNavToggle');
  if (toggle) {
    toggle.setAttribute('aria-expanded', 'true');
    toggle.setAttribute('aria-label', 'Close navigation menu');
    toggle.title = 'Close menu';
  }
}

function closeMobileNav(restoreFocus = false) {
  document.body.classList.remove('mobile-nav-open');
  const toggle = document.getElementById('mobileNavToggle');
  if (toggle) {
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Open navigation menu');
    toggle.title = 'Open menu';
    if (restoreFocus) toggle.focus({ preventScroll: true });
  }
}

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && document.body.classList.contains('mobile-nav-open')) {
    closeMobileNav(true);
  }
});

window.addEventListener('resize', () => {
  if (window.innerWidth > 768 && document.body.classList.contains('mobile-nav-open')) {
    closeMobileNav(false);
  }
});

async function nav(page, el) {
  /* ⭐ STRICT Role Check */
  const userRole = (window.currentUserRole || 'admin').toLowerCase();

  /* Staff may open Follow-ups for their Daily Entry tab only. */
  if (!['admin', 'staff'].includes(userRole) && ['followups', 'performance'].includes(page)) {
    if (typeof toast === 'function') toast('❌ এই page-এ access নেই', 'error');
    return;
  }

  /* Accountant may open Settings for account security only. */
  if (userRole === 'accountant') {
    const allowedPages = ['accounts', 'analytics', 'documents', 'reports', 'tasks', 'settings'];
    if (!allowedPages.includes(page)) {
      if (typeof toast === 'function') {
        toast('❌ এই page-এ access নেই', 'error');
      }
      return;
    }
  }

  /* Staff can use package creation, their Daily Entry, and permitted pages only. */
  if (userRole === 'staff') {
    const allowedPages = ['packages', 'followups', 'documents', 'reports', 'settings'];
    if (!allowedPages.includes(page)) {
      if (typeof toast === 'function') {
        toast('❌ আপনি এই page এ access পাননি', 'error');
      }
      return;
    }
  }

  /* Generic fallback */
  if (typeof canAccessPage === 'function' && !canAccessPage(page)) {
    if (typeof toast === 'function') {
      toast('❌ আপনি এই page এ access পাননি', 'error');
    }
    return;
  }

  closeMobileNav(false);

  document.querySelectorAll('.ni').forEach(n => n.classList.remove('act'));
  if (el) el.classList.add('act');
  document.querySelectorAll('.page').forEach(p => p.classList.remove('act'));
  const pg = $('page-' + page);
  if (pg) pg.classList.add('act');
  if (typeof setWinterDashboardActive === 'function') {
    setWinterDashboardActive(Boolean(pg));
  }
  const accountsResetButton = $('accountsResetButton');
  if (accountsResetButton) {
    accountsResetButton.style.display = page === 'accounts' && isAdmin() ? 'inline-flex' : 'none';
  }
  try {
    localStorage.setItem('umrah_active_page', page);
  } catch (e) {}

  const t = TITLES[page] || TITLES.dashboard;
  const user = window.firebaseAuth?.currentUser;
  const name = window.__currentUserDisplayName
    || user?.displayName
    || user?.email?.split('@')[0]
    || 'User';

  if (page === 'dashboard') {
    const pt = $('pageTitle');
    if (pt) pt.innerHTML = `Welcome back, <span>${esc(name)}!</span>`;
  } else {
    const pt = $('pageTitle');
    if (pt) pt.innerHTML = t[0];
  }
  const ps = $('pageSubtitle');
  if (ps) ps.textContent = t[1];

  /* Route to page renderers */
  if (page === 'dashboard') renderDashboard();
  if (page === 'analytics') renderAnalytics();
  if (page === 'packages') renderPackages();
  if (page === 'followups') switchFollowTab(isStaff() ? 'daily' : 'lead');
  if (page === 'makkah') renderHotelsTable('makkah');
  if (page === 'madinah') renderHotelsTable('madinah');
  if (page === 'vacationHotels') renderVacationHotelsTable();
  if (page === 'flights') renderFlightsTable();
  if (page === 'transports') renderTransportsTable();
  if (page === 'visas') renderVisasTable();
  if (page === 'ziyarah') renderZiyarahMasterPage();
  if (page === 'services') renderServicesTable();
  if (page === 'customers') renderCustomersTable();
  if (page === 'vendors') renderVendorsTable();
  if (page === 'settings') {
    loadSettingsForm();
    if (isAdmin() && typeof renderStaffList === 'function') setTimeout(renderStaffList, 300);
  }

  /* Business pages */
  if (page === 'reports') renderReports();
  if (page === 'accounts') renderAccounts();
  if (page === 'performance') renderPerformance();
  if (page === 'tasks') {
    if (typeof renderTaskStats === 'function') {
      renderTaskStats();
      renderTaskTabs();
      renderTaskGrid();
    }
  }
  if (page === 'documents') renderDocuments();
}

function updateSidebarBadges() {
  const set = (id, n) => {
    const e = $(id);
    if (e) e.textContent = n > 0 ? n : '';
  };

  set('navPkgCount', STORE.packages.length);
  set('navMakkahCount', STORE.makkahHotels.length);
  set('navMadinahCount', STORE.madinahHotels.length);
  set('navVacationHotelCount', STORE.vacationHotels.length);
  set('navFlightCount', STORE.flights.length);
  set('navTransportCount', STORE.transports.length);
  set('navVisaCount', STORE.visas.length);
  set('navZiyarahCount', STORE.ziyarah.length);

  const todayStr = today();
  const duePkg = STORE.packages.filter(p =>
    p.status === 'Follow-up' ||
    (p.followupDate && p.followupDate <= todayStr &&
      !['Confirmed','Paid','Travelled','Completed','Cancelled'].includes(p.status))
  ).length;
  const dueLead = STORE.followups.filter(f => {
    const deadline = f.nextDate || f.date;
    return deadline && deadline <= todayStr && !f.completed;
  }).length;
  set('navFollowCount', duePkg + dueLead);

  if (window.tasksCache) {
    const taskDue = window.tasksCache.filter(t => !t.completed && t.due && t.due <= todayStr).length;
    set('navTaskCount', taskDue);
  }
}