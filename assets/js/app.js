/* ============================================================
   UMRAH BUILDER — APP INIT (v6 — Safe Navigation)
   ============================================================ */

async function init() {
  try {
    if (window.firebaseAuthStateReady) {
      const user = await window.firebaseAuthStateReady;
      if (!user) return;
    }
    await openDB();

    if (window.firebaseAuth?.currentUser && typeof loadUserRole === 'function') {
      await loadUserRole();
    }
    if (typeof updateUserUI === 'function') await updateUserUI();

    const role = (window.currentUserRole || 'admin').toLowerCase();

    if (role === 'admin') {
      try {
        await dbDelete(STORES.settings, 'gemini_config');
      } catch (e) {}
    }

    const getForAdmin = async (storeName) => {
      if (role !== 'admin') return [];
      try {
        return await dbGetAll(storeName);
      } catch (e) {
        console.warn(`Could not load ${storeName}:`, e);
        return [];
      }
    };
    const getForPackageBuilder = async (storeName) => {
      if (role !== 'admin' && role !== 'staff') return [];
      try {
        return await dbGetAll(storeName);
      } catch (e) {
        console.warn(`Could not load ${storeName}:`, e);
        return [];
      }
    };
    const getForAdminAndAccountant = async (storeName) => {
      if (role !== 'admin' && role !== 'accountant') return [];
      try {
        return await dbGetAll(storeName);
      } catch (e) {
        console.warn(`Could not load ${storeName}:`, e);
        return [];
      }
    };
    const getForPackageBuilderAndAccounts = async (storeName) => {
      if (role !== 'admin' && role !== 'accountant' && role !== 'staff') return [];
      try {
        return await dbGetAll(storeName);
      } catch (e) {
        console.warn(`Could not load ${storeName}:`, e);
        return [];
      }
    };
    const getDailyLeadEntries = async () => {
      if (role === 'admin') return getForAdmin(STORES.dailyLeadEntries);
      if (role !== 'staff') return [];
      try {
        return await dbGetDailyLeadEntriesForUser(window.firebaseAuth?.currentUser?.uid);
      } catch (e) {
        console.warn('Could not load the current user daily lead entries:', e);
        return [];
      }
    };

    const [mk, md, vh, f, t, v, z, sv, p, c, vend, pay, fu, dle] = await Promise.all([
      getForPackageBuilder(STORES.makkahHotels),
      getForPackageBuilder(STORES.madinahHotels),
      getForPackageBuilder(STORES.vacationHotels),
      getForPackageBuilder(STORES.flights),
      getForPackageBuilder(STORES.transports),
      getForPackageBuilder(STORES.visas),
      getForPackageBuilder(STORES.ziyarah),
      getForPackageBuilder(STORES.services),
      dbGetAll(STORES.packages),
      getForAdminAndAccountant(STORES.customers),
      getForPackageBuilderAndAccounts(STORES.vendors),
      getForAdminAndAccountant(STORES.payments),
      getForAdmin(STORES.followups),
      getDailyLeadEntries()
    ]);

    STORE.makkahHotels = mk; STORE.madinahHotels = md; STORE.vacationHotels = vh; STORE.flights = f;
    STORE.transports = t; STORE.visas = v; STORE.ziyarah = z; STORE.services = sv;
    STORE.packages = p; STORE.customers = c; STORE.vendors = vend;
    STORE.payments = pay; STORE.followups = fu; STORE.dailyLeadEntries = dle;

    if (typeof loadChatState === 'function') loadChatState();
    await Promise.all([
      typeof loadTheme === 'function' ? loadTheme() : Promise.resolve(),
      typeof refreshUserProfiles === 'function' ? refreshUserProfiles() : Promise.resolve(),
      typeof loadSettingsForm === 'function' ? loadSettingsForm() : Promise.resolve()
    ]);
    if (typeof updateSidebarBadges === 'function') updateSidebarBadges();

    if (role === 'admin') (async () => {
      let transportFixed = 0;
      for (const t of STORE.transports) {
        const correctCap = VEHICLE_CAPACITY[t.vehicle];
        if (correctCap && t.capacity !== correctCap) {
          t.capacity = correctCap; t.updatedAt = Date.now();
          await dbSave(STORES.transports, t); transportFixed++;
        }
      }
      if (transportFixed > 0) STORE.transports = await dbGetAll(STORES.transports);

      let fixed = 0;
      for (const pkg of STORE.packages) {
        const sourceItinerary = Array.isArray(pkg.itinerary) ? pkg.itinerary : [];
        const seen = new Set();
        const cleanItin = [];
        sourceItinerary.forEach((it) => {
          const key = `${it.day}-${it.title || ''}-${it.description || ''}`;
          if (seen.has(key)) return;
          seen.add(key);
          const newIdx = cleanItin.length + 1;
          cleanItin.push({ ...it, id: newIdx, day: newIdx });
        });
        const maxDays = pkg.days || cleanItin.length;
        const capped = cleanItin.slice(0, maxDays);
        const cleanInclusions = typeof dedupeTextItems === 'function' ? dedupeTextItems(pkg.inclusions || []) : (pkg.inclusions || []);
        const cleanExclusions = typeof dedupeTextItems === 'function' ? dedupeTextItems(pkg.exclusions || []) : (pkg.exclusions || []);
        const changed = capped.length !== sourceItinerary.length || cleanInclusions.length !== (pkg.inclusions || []).length || cleanExclusions.length !== (pkg.exclusions || []).length;
        if (changed) {
          pkg.itinerary = capped; pkg.inclusions = cleanInclusions; pkg.exclusions = cleanExclusions;
          pkg.updatedAt = Date.now(); await dbSave(STORES.packages, pkg); fixed++;
        }
      }
      if (fixed > 0) STORE.packages = await dbGetAll(STORES.packages);
    })();

    if (window.firebaseAuth?.currentUser && typeof loadUserRole === 'function') await loadUserRole();
    
    let savedPage = null;
    try { savedPage = localStorage.getItem('umrah_active_page'); } catch (e) {}
    const permissions = window.currentUserPermissions;
    const fallbackPage = permissions?.pages?.includes('dashboard') ? 'dashboard' : (permissions?.pages?.[0] || 'dashboard');
    const initialPage = savedPage && typeof canAccessPage === 'function' && canAccessPage(savedPage) ? savedPage : fallbackPage;
    const navItem = document.querySelector(`.ni[data-page="${initialPage}"]`);
    
    // ⭐ Safe Navigation (এরর দূর করার জন্য)
    try {
      if (typeof nav === 'function') await nav(initialPage, navItem);
    } catch (navErr) {
      console.warn('Navigation safe-guard caught error:', navErr);
      if (initialPage === 'packages' && typeof renderPackages === 'function') renderPackages();
    }
    if (typeof showLoginOverview === 'function') {
      setTimeout(showLoginOverview, 650);
    }
    
    document.body.classList.add('app-ready');
    if (typeof toast === 'function') toast('✅ Package Builder ready');
  } catch (e) {
    console.error('Init failed:', e);
    document.body.classList.add('app-ready');
    if (typeof toast === 'function') toast('Init failed: ' + e.message, 'error');
  }
}

window.addEventListener('load', () => {
  init();
});

async function runMigration() {
  try {
    const user = window.firebaseAuth?.currentUser;
    if (!user) { alert('❌ আপনি লগইন করেননি!'); return; }

    const myUid = user.uid;
    const profile = await dbGetUserProfile() || {};
    const myName = profile.name || user.displayName || user.email || 'User';
    const confirmMsg = `⚠️ Migration চালাবেন?\n\n👤 User: ${myName}\n📧 Email: ${user.email}\n🔑 UID: ${myUid}\n\nএই ইউজারের নামে শুধু পুরনো কাস্টমার যুক্ত হবে। প্যাকেজের মালিকানা ও sales credit পরিবর্তন হবে না।\n\nContinue?`;
    if (!confirm(confirmMsg)) return;

    if (typeof showLoading === 'function') showLoading('Migrating data...');

    let custCount = 0;
    for (const cust of STORE.customers) {
      if (!cust.userId) { cust.userId = myUid; await dbSave(STORES.customers, cust); custCount++; }
    }
    STORE.customers = await dbGetAll(STORES.customers);

    if (typeof hideLoading === 'function') hideLoading();
    alert(`✅ Migration সফল!\n\n👤 ${myName} এর নামে:\n👥 ${custCount} জন কাস্টমার`);

    if (typeof renderDashboard === 'function') await renderDashboard();
    if (typeof renderPackages === 'function') renderPackages();
    if (typeof renderCustomersTable === 'function') renderCustomersTable();
  } catch (err) {
    console.error('Migration failed:', err);
    if (typeof hideLoading === 'function') hideLoading();
    alert('❌ Migration failed: ' + err.message);
  }
}