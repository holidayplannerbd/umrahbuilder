/* ============================================================
   UMRAH BUILDER — PAGES / DASHBOARD
   Firestore userProfiles ব্যবহার করে নাম ও ছবি
   ============================================================ */

/* ⭐ Firebase Auth + Firestore profile থেকে ইউজারের তথ্য */
async function getCurrentUserInfo() {
  const user = window.firebaseAuth?.currentUser;
  if (!user) return { name: 'User', photo: '', email: '', user: null, profile: {} };

  let profile = {};
  try {
    if (typeof dbGetUserProfile === 'function') {
      profile = await dbGetUserProfile() || {};
    }
  } catch (e) {
    console.warn('Could not load profile:', e);
  }

  const name = profile.name
    || user.displayName
    || (user.email ? user.email.split('@')[0] : 'User');

  const photo = profile.photo || user.photoURL || '';
  const email = user.email || '';

  return { name, photo, email, user, profile };
}

async function updateUserUI() {
  const { name, photo, email, user, profile } = await getCurrentUserInfo();
  window.__currentUserProfile = profile;
  window.__currentUserDisplayName = name;

  const analyticsImportButton = $('analyticsImportButton');
  if (analyticsImportButton) analyticsImportButton.style.display = isAdmin() ? '' : 'none';

  const sideName = $('sideName');
  if (sideName) sideName.textContent = name;
  const sideEmail = $('sideEmail');
  if (sideEmail) sideEmail.textContent = email;
  renderUserAvatar(photo, name, 'sideAvatar', 'sideAvatarFallback');
  renderUserAvatar(photo, name, 'anAvatarImg', 'anAvatarFallback');

  const analyticsName = $('anProfileName');
  if (analyticsName) analyticsName.textContent = name;

  const profilePreview = $('profilePicPreview');
  if (profilePreview) {
    profilePreview.innerHTML = photo
      ? `<img src="${esc(photo)}" alt="">`
      : `<span id="profilePicFallback">${esc((name[0] || 'U').toUpperCase())}</span>`;
  }

  const settingsName = $('setUserName');
  if (settingsName && document.activeElement !== settingsName) settingsName.value = profile.name || user?.displayName || '';
  const settingsEmail = $('setUserEmail');
  if (settingsEmail) settingsEmail.value = email;
  const settingsPhone = $('setUserPhone');
  if (settingsPhone && document.activeElement !== settingsPhone) settingsPhone.value = profile.phone || user?.phoneNumber || '';
  const settingsRole = $('setUserRole');
  if (settingsRole && document.activeElement !== settingsRole) settingsRole.value = profile.role || '';

  return { name, photo, email, user, profile };
}

/* ⭐ ইউজারের ছবি বা প্রথম অক্ষর দেখানো */
function renderUserAvatar(photoURL, name, imgId, fallbackId) {
  const imgEl = $(imgId);
  const fallbackEl = $(fallbackId);
  if (!imgEl) return;

  if (photoURL) {
    imgEl.src = photoURL;
    imgEl.style.display = 'block';
    imgEl.style.visibility = 'visible';
    imgEl.style.objectFit = 'cover';
    if (fallbackEl) fallbackEl.style.display = 'none';
  } else {
    imgEl.style.display = 'none';
    if (fallbackEl) {
      fallbackEl.style.display = 'flex';
      fallbackEl.textContent = (name?.[0] || 'A').toUpperCase();
    }
  }
}

/* ⭐ প্যাকেজের মালিকের নাম বের করা */
function getPackageOwnerName(pkg) {
  if (!pkg || !pkg.userId) return '';

  const cu = window.firebaseAuth?.currentUser;

  if (cu && cu.uid === pkg.userId) {
    return cu.displayName || cu.email?.split('@')[0] || 'You';
  }

  const profiles = window.__userProfiles || {};
  if (profiles[pkg.userId]?.name) return profiles[pkg.userId].name;

  return '';
}

/* ⭐ আমার প্যাকেজ কিনা চেক */
function isMyPackage(pkg) {
  const cu = window.firebaseAuth?.currentUser;
  return cu && pkg.userId === cu.uid;
}

function isLoginOverviewTaskAssigned(task, uid, email) {
  if (!task.assignedTo) return String(task.createdBy || '') === uid;
  const assigned = Array.isArray(task.assignedTo) ? task.assignedTo : [task.assignedTo];
  return assigned.some(value =>
    String(value || '').toLowerCase() === String(uid || '').toLowerCase() ||
    String(value || '').toLowerCase() === String(email || '').toLowerCase() ||
    String(value || '').toLowerCase() === 'both'
  );
}

async function showLoginOverview() {
  const shouldShow = localStorage.getItem('umrah_show_login_overview');
  if (!shouldShow) return;
  localStorage.removeItem('umrah_show_login_overview');

  const user = window.firebaseAuth?.currentUser;
  if (!user) return;
  const info = await getCurrentUserInfo();
  const todayStr = today();
  if (typeof refreshUserProfiles === 'function') await refreshUserProfiles();

  let allTasks = window.tasksState?.tasks || [];
  if (!allTasks.length) {
    try {
      const { collection, getDocs } = window.firebaseFns;
      const snap = await getDocs(collection(window.firebaseDB, 'tasks'));
      allTasks = [];
      snap.forEach(doc => allTasks.push({ ...doc.data(), id: doc.data().id || doc.id }));
      if (window.tasksState) window.tasksState.tasks = allTasks;
    } catch (e) {
      allTasks = [];
    }
  }

  const pendingTasks = allTasks.filter(task =>
    !task.done &&
    String(task.status || '').toLowerCase() !== 'done'
  ).sort((a, b) => String(a.due || a.dueDate || a.deadline || '').localeCompare(String(b.due || b.dueDate || b.deadline || '')));

  const overdueTasks = pendingTasks.filter(task =>
    (task.due || task.dueDate || task.deadline) &&
    String(task.due || task.dueDate || task.deadline) < todayStr
  );
  const todayTasks = pendingTasks.filter(task =>
    String(task.dueDate || task.due || task.deadline) === todayStr
  );

  const pendingFollows = (STORE.followups || []).filter(f =>
    !f.completed &&
    !['won', 'lost', 'hold'].includes(normalizeLeadStatus(f.status))
  ).sort((a, b) =>
    String(a.nextDate || a.date || '').localeCompare(String(b.nextDate || b.date || ''))
  );
  const dueFollows = pendingFollows.filter(f =>
    (f.nextDate || f.date) && String(f.nextDate || f.date) <= todayStr
  );

  const packageFollows = (STORE.packages || []).filter(p =>
    p.status === 'Follow-up' ||
    (p.followupDate && p.followupDate <= todayStr &&
      !['Confirmed', 'Paid', 'Travelled', 'Completed', 'Cancelled'].includes(p.status))
  );

  let dueAmount = 0;
  const dueCustomers = [];
  (STORE.customers || []).forEach(customer => {
    if (typeof getCustomerTotals === 'function') {
      const due = Math.max(0, Number(getCustomerTotals(customer)?.due || 0));
      dueAmount += due;
      if (due > 0) dueCustomers.push({ name: customer.customerName || 'Customer', phone: customer.phone || '', due });
    }
  });
  dueCustomers.sort((a, b) => b.due - a.due);

  const unreadNotifications = (NOTIF_STATE?.notifications || []).filter(n => !n.read).length;
  const completedTasks = allTasks.filter(task =>
    task.done === true || String(task.status || '').toLowerCase() === 'done'
  ).length;

  $('loginOverviewName').textContent = `Welcome back, ${info.name}`;
  $('loginOverviewRole').textContent = `${info.profile?.role ? info.profile.role[0].toUpperCase() + info.profile.role.slice(1) : 'Team'} account`;
  $('loginOverviewTime').textContent = new Intl.DateTimeFormat('en-US', {
    weekday: 'long', month: 'short', day: 'numeric'
  }).format(new Date()).toUpperCase();

  const avatar = $('loginOverviewAvatar');
  if (avatar) {
    avatar.innerHTML = info.photo
      ? `<img src="${esc(info.photo)}" alt="${esc(info.name)}">`
      : esc((info.name?.[0] || 'U').toUpperCase());
  }

  const profiles = window.__userProfiles || {};
  const employeeMap = new Map();
  Object.values(profiles).forEach(profile => {
    if (profile?.uid && String(profile.role || '').toLowerCase() !== 'accountant') {
      employeeMap.set(String(profile.uid), profile);
    }
  });
  if (typeof TEAM_MEMBERS !== 'undefined') {
    TEAM_MEMBERS.forEach(member => {
      if (!employeeMap.has(String(member.id))) employeeMap.set(String(member.id), member);
    });
  }
  const employees = [...employeeMap.values()];

  const taskMatchesEmployee = (task, employee) => {
    const identities = [employee.uid, employee.id, employee.email, employee.name]
      .filter(Boolean).map(value => String(value).toLowerCase());
    const assigned = Array.isArray(task.assignedTo) ? task.assignedTo : [task.assignedTo];
    return assigned.some(value => {
      const identity = String(value || '').toLowerCase();
      return identities.includes(identity) || identity === 'both';
    });
  };
  const leadMatchesEmployee = (lead, employee) => {
    const identities = [employee.uid, employee.id, employee.email, employee.name]
      .filter(Boolean).map(value => String(value).toLowerCase());
    return identities.includes(String(lead.assignedTo || '').toLowerCase());
  };

  $('loginOverviewStats').innerHTML = `
    <div class="login-overview-stat"><span>Team Members</span><strong>${employees.length}</strong></div>
    <div class="login-overview-stat"><span>Tasks Due</span><strong>${pendingTasks.length}</strong></div>
    <div class="login-overview-stat"><span>Follow-ups</span><strong>${dueFollows.length}</strong></div>
    <div class="login-overview-stat"><span>Package Due</span><strong>${packageFollows.length}</strong></div>
    <div class="login-overview-stat"><span>Customer Due</span><strong>${fmt(dueAmount)}</strong></div>
  `;

  const teamHtml = employees.slice(0, 8).map(employee => {
    const employeeId = employee.uid || employee.id || '';
    const employeeTasks = pendingTasks.filter(task => taskMatchesEmployee(task, employee));
    const employeeLeads = dueFollows.filter(lead => leadMatchesEmployee(lead, employee));
    const employeeName = employee.name || employee.email?.split('@')[0] || 'Employee';
    const employeeRole = employee.role || 'staff';
    const photo = employee.photo || '';
    return `
      <div class="login-overview-team-card">
        <div class="login-overview-team-avatar">
          ${photo ? `<img src="${esc(photo)}" alt="${esc(employeeName)}">` : esc(employeeName[0]?.toUpperCase() || 'E')}
        </div>
        <div class="login-overview-team-main">
          <b>${esc(employeeName)}</b>
          <span>${esc(employeeRole[0]?.toUpperCase() + employeeRole.slice(1))}</span>
        </div>
        <div class="login-overview-team-count"><b>${employeeTasks.length}</b><span>Tasks</span></div>
        <div class="login-overview-team-count follow"><b>${employeeLeads.length}</b><span>Leads</span></div>
      </div>`;
  }).join('');
  $('loginOverviewTeam').innerHTML = teamHtml || `<div class="login-overview-empty">No employee profiles found</div>`;

  const taskItems = pendingTasks.slice(0, 6);
  $('loginOverviewTaskCount').textContent = `${pendingTasks.length} pending`;
  $('loginOverviewTasks').innerHTML = taskItems.length ? taskItems.map(task => {
    const dueDate = task.due || task.dueDate || task.deadline || '';
    const overdue = dueDate && dueDate < todayStr;
    return `<div class="login-overview-item">
      <div class="login-overview-item-icon">${overdue ? '⚠️' : '📋'}</div>
      <div class="login-overview-item-main">
        <b>${esc(task.title || task.name || 'Untitled task')}</b>
        <span>${overdue ? 'Overdue' : 'Due'} · ${esc(dueDate || 'No date')}</span>
      </div>
    </div>`;
  }).join('') : `<div class="login-overview-empty">✅ No pending tasks</div>`;

  const followItems = dueFollows.slice(0, 6);
  $('loginOverviewFollowCount').textContent = `${dueFollows.length} due`;
  $('loginOverviewFollows').innerHTML = followItems.length ? followItems.map(f => {
    const date = f.nextDate || f.date || '';
    return `<div class="login-overview-item">
      <div class="login-overview-item-icon">🔔</div>
      <div class="login-overview-item-main">
        <b>${esc(f.name || 'Lead follow-up')}</b>
        <span>${esc(f.nextAction || f.serviceInterest || 'Follow up')} · ${esc(date)}</span>
      </div>
    </div>`;
  }).join('') : `<div class="login-overview-empty">✅ No due follow-ups</div>`;

  $('loginOverviewPaymentCount').textContent = `${dueCustomers.length} customer${dueCustomers.length === 1 ? '' : 's'}`;
  $('loginOverviewPayments').innerHTML = dueCustomers.slice(0, 6).length
    ? dueCustomers.slice(0, 6).map(customer => `<div class="login-overview-item">
        <div class="login-overview-item-icon" style="background:var(--red-bg)">💳</div>
        <div class="login-overview-item-main">
          <b>${esc(customer.name)}</b>
          <span>${esc(customer.phone || 'No phone')} · Due ${fmt(customer.due)}</span>
        </div>
      </div>`).join('')
    : `<div class="login-overview-empty">✅ No customer payment dues</div>`;

  const totalAttention = pendingTasks.length + dueFollows.length + packageFollows.length;
  $('loginOverviewDone').innerHTML = totalAttention
    ? `${pendingTasks.length ? `<b>${overdueTasks.length + todayTasks.length}</b> urgent · ` : ''}${completedTasks} task${completedTasks === 1 ? '' : 's'} completed · ${unreadNotifications} unread`
    : 'Everything pending is cleared';

  openModal('loginOverviewModal');
}

function startWorkingFromLoginOverview() {
  closeModal('loginOverviewModal');
  showMotivationalQuote();
}

function getDailyMotivationalQuote(date = new Date()) {
  const quotes = [
    'প্রতিটি ভালো যাত্রা শুরু হয় একটি ছোট পদক্ষেপ দিয়ে।',
    'আজকের যত্নশীল কাজই আগামী দিনের আস্থার ভিত্তি।',
    'একটি আন্তরিক সেবা, কারও ভ্রমণকে স্মরণীয় করে তুলতে পারে।',
    'ধৈর্য, মনোযোগ আর সদিচ্ছা—সাফল্যের প্রতিদিনের সঙ্গী।',
    'আজ যা গুছিয়ে শুরু করবেন, কাল সেটাই আপনাকে এগিয়ে দেবে।',
    'বড় সাফল্য গড়ে ওঠে প্রতিদিনের ছোট ছোট ভালো সিদ্ধান্তে।',
    'মন দিয়ে শোনা—ভালো সেবার প্রথম ধাপ।',
    'সময়ের যত্ন নিলে, সুযোগও আপনার পাশে এসে দাঁড়ায়।',
    'প্রতিটি সমস্যার ভেতরেই লুকিয়ে থাকে উন্নতির একটি পথ।',
    'বিশ্বাস তৈরি হয় কথা দিয়ে নয়, ধারাবাহিক কাজ দিয়ে।',
    'একটু বেশি যত্ন, আপনার কাজকে করে তুলতে পারে অসাধারণ।',
    'পরিকল্পনা পথ দেখায়, আর নিয়মিত চেষ্টা গন্তব্যে পৌঁছায়।',
    'ভালো দল একসঙ্গে শুধু কাজ করে না—একে অন্যকে এগিয়েও দেয়।',
    'আজকের একটি সঠিক পদক্ষেপ আগামীকালের অনেক দুশ্চিন্তা কমায়।',
    'কাজ যত পরিষ্কার, সিদ্ধান্ত তত সহজ।',
    'নতুন কিছু শেখার জন্য প্রতিটি দিনই ভালো দিন।',
    'ধীর গতিও অগ্রগতি—যদি আপনি থেমে না যান।',
    'সততা হলো এমন এক প্রতিশ্রুতি, যা প্রতিদিন কাজে দেখাতে হয়।',
    'মনোযোগ দিন সমাধানে; ছোট অগ্রগতিও উদযাপন করুন।',
    'মানুষের আস্থা অর্জনই সেবার সবচেয়ে সুন্দর পুরস্কার।',
    'একটি গোছানো শুরু, পুরো দিনটাকে সহজ করে দিতে পারে।',
    'ভুল থেকে শিক্ষা নিলে, পরের পদক্ষেপ আরও শক্ত হয়।',
    'প্রতিটি যাত্রার পেছনে থাকে কারও স্বপ্ন—সেটিকে যত্নে রাখুন।',
    'সাফল্য শুধু গন্তব্য নয়, প্রতিদিনের ভালো অভ্যাসও।',
    'আপনার ইতিবাচক মনোভাব, দলের জন্যও নতুন শক্তি হতে পারে।',
    'যে কাজ আজ শুরু হয়, তারই একদিন সুন্দর ফল দেখা যায়।',
    'সহজ করে বলুন, মন দিয়ে করুন, আর দায়িত্ব নিয়ে শেষ করুন।',
    'প্রতিটি গ্রাহকের জন্য আন্তরিকতা—এটাই আপনার আলাদা পরিচয়।',
    'চ্যালেঞ্জ এলে মনে রাখুন, দক্ষতা গড়ে ওঠে চেষ্টা করতে করতেই।',
    'আজকের সেরা কাজটি করুন; বাকিটা ধাপে ধাপে এগোবে।'
  ];
  const dayNumber = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  const quoteIndex = ((dayNumber % quotes.length) + quotes.length) % quotes.length;
  return quotes[quoteIndex];
}

function showMotivationalQuote() {
  const quote = getDailyMotivationalQuote();
  const text = $('dailyQuoteText');
  const cursor = $('dailyQuoteCursor');
  const modal = $('dailyQuoteModal');
  if (!text || !modal) return;

  if (window.loginQuoteTypingTimer) clearTimeout(window.loginQuoteTypingTimer);
  text.textContent = '';
  text.setAttribute('aria-label', quote);
  if (cursor) cursor.hidden = false;
  openModal('dailyQuoteModal');
  $('dailyQuoteHeading')?.focus();

  const segments = typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter('bn', { granularity: 'grapheme' }).segment(quote), part => part.segment)
    : Array.from(quote);
  let index = 0;
  const finishTyping = () => {
    text.textContent = quote;
    if (cursor) cursor.hidden = true;
    window.loginQuoteTypingTimer = null;
  };
  const typeNext = () => {
    if (!modal.classList.contains('act')) return;
    text.textContent += segments[index++];
    if (index < segments.length) {
      window.loginQuoteTypingTimer = setTimeout(typeNext, 42);
    } else {
      if (cursor) cursor.hidden = true;
      window.loginQuoteTypingTimer = null;
    }
  };

  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion) {
    finishTyping();
  } else {
    window.loginQuoteTypingTimer = setTimeout(typeNext, 320);
  }
}

function finishMotivationalQuote() {
  if (window.loginQuoteTypingTimer) {
    clearTimeout(window.loginQuoteTypingTimer);
    window.loginQuoteTypingTimer = null;
  }
  closeModal('dailyQuoteModal');

  const allowedPages = window.currentUserPermissions?.pages || [];
  const page = typeof canAccessPage === 'function' && !canAccessPage('dashboard')
    ? (allowedPages[0] || 'dashboard')
    : 'dashboard';
  const navItem = document.querySelector(`.ni[data-page="${page}"]`);
  if (typeof nav === 'function') nav(page, navItem);
}

/* ==================== RENDER DASHBOARD ==================== */
const DASHBOARD_WIDGET_KEYS = ['overview', 'focus', 'followups', 'travel', 'charts', 'workspace'];

function getDashboardPreferenceStorageKey() {
  const user = window.firebaseAuth?.currentUser;
  return `umrah_dashboard_widgets_${user?.uid || user?.email || 'local'}`;
}

function getDashboardWidgetPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(getDashboardPreferenceStorageKey()) || '{}');
    return Object.fromEntries(DASHBOARD_WIDGET_KEYS.map(key => [key, saved[key] !== false]));
  } catch (error) {
    console.warn('Dashboard preferences could not be loaded:', error);
    return Object.fromEntries(DASHBOARD_WIDGET_KEYS.map(key => [key, true]));
  }
}

function applyDashboardWidgetPreferences() {
  const preferences = getDashboardWidgetPreferences();
  document.querySelectorAll('[data-dashboard-widget]').forEach(widget => {
    const visible = preferences[widget.dataset.dashboardWidget] !== false;
    widget.classList.toggle('dashboard-widget-hidden', !visible);
  });
  document.querySelectorAll('[data-dashboard-setting]').forEach(input => {
    input.checked = preferences[input.dataset.dashboardSetting] !== false;
  });
  return preferences;
}

function setDashboardWidgetVisibility(widgetName, visible) {
  if (!DASHBOARD_WIDGET_KEYS.includes(widgetName)) return;
  const preferences = getDashboardWidgetPreferences();
  preferences[widgetName] = !!visible;
  try {
    localStorage.setItem(getDashboardPreferenceStorageKey(), JSON.stringify(preferences));
  } catch (error) {
    console.error('Dashboard preference could not be saved:', error);
    toast('Could not save dashboard layout: ' + error.message, 'error');
    return;
  }
  applyDashboardWidgetPreferences();
  if ((widgetName === 'overview' || widgetName === 'workspace') && visible) {
    renderDashboard();
    return;
  }
  if (widgetName === 'focus' && visible) renderDashboardFocus();
  if (widgetName === 'followups' && visible) renderDashboardFollowupQueue();
  if (widgetName === 'travel' && visible) renderUpcomingTravelAlerts();
  if (widgetName === 'charts' && visible) updateCharts();
}

function resetDashboardWidgets() {
  try {
    localStorage.removeItem(getDashboardPreferenceStorageKey());
    renderDashboard();
  } catch (error) {
    console.error('Dashboard layout reset failed:', error);
    toast('Could not reset dashboard layout: ' + error.message, 'error');
  }
}

async function renderDashboard() {
  const widgetVisible = applyDashboardWidgetPreferences();
  const setNum = (id, n) => {
    const e = $(id);
    if (e) e.textContent = n;
  };

  const { name: displayName, photo: userPhoto, email: userEmail, user } = await getCurrentUserInfo();

  // পেজ টাইটেল
  const nameEl = $('pageTitle');
  if (nameEl) nameEl.innerHTML = `Welcome back, <span>${esc(displayName)}!</span>`;

  // সাইডবারে নাম ও ইমেইল
  const sideNameEl = $('sideName');
  if (sideNameEl) sideNameEl.textContent = displayName;
  const sideEmailEl = $('sideEmail');
  if (sideEmailEl) sideEmailEl.textContent = userEmail || '';

  // সাইডবার ও Analytics ছবি
  renderUserAvatar(userPhoto, displayName, 'sideAvatar', 'sideAvatarFallback');
  renderUserAvatar(userPhoto, displayName, 'anAvatarImg', 'anAvatarFallback');

  // Analytics নাম
  const anNameEl = $('anProfileName');
  if (anNameEl) anNameEl.textContent = displayName;

  // Settings প্রোফাইল ছবি
  const profilePicPreview = $('profilePicPreview');
  if (profilePicPreview) {
    if (userPhoto) {
      profilePicPreview.innerHTML = `<img src="${userPhoto}" alt="">`;
    } else {
      profilePicPreview.innerHTML = `<span id="profilePicFallback">${(displayName?.[0] || 'A').toUpperCase()}</span>`;
    }
  }

  if (widgetVisible.overview) {
  /* ⭐ Packages সংখ্যা */
  let myPackageCount = STORE.packages.filter(p => p.status === 'Paid').length;
  if (user) {
    myPackageCount = STORE.packages.filter(p => p.userId === user.uid && p.status === 'Paid').length;
  }
  setNum('statPackages', myPackageCount);

  /* ⭐ বাকি ডেটা */
  setNum('statCustomers', STORE.customers.length);

  let totalDue = 0;
  STORE.customers.forEach(c => {
    const t = getCustomerTotals(c);
    totalDue += t.due;
  });
  const dueEl = $('statDue');
  if (dueEl) dueEl.textContent = fmt(totalDue).replace('৳ ', '৳');

  let totalReceived = 0;
  STORE.customers.forEach(c => {
    (c.payments || []).forEach(p => {
      totalReceived += Math.max(0, Number(p.amount || 0));
    });
  });
  STORE.packages.forEach(p => {
    const advance = getPackageAdvance(p);
    if (advance <= 0) return;
    let alreadyRecorded = false;
    STORE.customers.forEach(c => {
      if (alreadyRecorded) return;
      (c.payments || []).forEach(pm => {
        if (String(pm.packageId) === String(p.id) && pm.isAdvance) alreadyRecorded = true;
      });
    });
    if (!alreadyRecorded) totalReceived += advance;
  });
  const revEl = $('statRevenue');
  if (revEl) revEl.textContent = fmt(totalReceived).replace('৳ ', '৳');
  }

  /* Recent Packages */
  const el = $('recentPackagesList');
  if (el && widgetVisible.workspace) {
    const recent = STORE.packages.slice()
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, 5);

    if (!recent.length) {
      el.innerHTML = '<div class="empty-slot"><span class="ic">📦</span>No packages yet — Create your first!</div>';
    } else {
      el.innerHTML = recent.map(p => {
        const cls = (p.status || 'draft').toLowerCase().replace(/\s+/g, '-');
        const ownerName = getPackageOwnerName(p);
        const isMe = isMyPackage(p);

        return `<div class="pkg-row" onclick="viewPackage(${p.id})">
          <span class="pkg-row-dot ${cls}"></span>
          <div class="pkg-row-info">
            <h4>${esc(p.name) || 'Untitled'}</h4>
            <div class="meta">
              ${ownerName ? `<span style="color:${isMe ? 'var(--primary)' : 'var(--blue)'};font-weight:700">👤 ${esc(ownerName)}${isMe ? ' (You)' : ''}</span>` : ''}
              <span>${p.nights || 0}N / ${p.days || 0}D</span>
              <span>${p.paxAdult || 0} adults</span>
            </div>
          </div>
          <span class="pkg-row-badge ${cls}">${esc(p.status || 'Draft')}</span>
          <span class="pkg-row-price">${fmt(p.grandTotal)}</span>
        </div>`;
      }).join('');
    }
  }

  // ⭐ Recent Tasks লোড করা (সঠিক জায়গায়)
  if (widgetVisible.workspace && typeof renderDashboardTasks === 'function') {
    await renderDashboardTasks();
  }
  if (widgetVisible.focus) renderDashboardFocus();
  if (widgetVisible.followups) renderDashboardFollowupQueue();
  if (widgetVisible.travel) renderUpcomingTravelAlerts();

  if (widgetVisible.charts) updateCharts();
  if (typeof updateSidebarBadges === 'function') updateSidebarBadges();
}

function renderDashboardFocus() {
  const el = $('dashboardFocus');
  if (!el) return;

  const todayDate = today();
  const dueTasks = (window.tasksState?.tasks || []).filter(task => {
    const dueDate = task.dueDate || task.due || task.deadline || '';
    return !task.done && String(task.status || '').toLowerCase() !== 'done' && dueDate && dueDate <= todayDate;
  }).length;
  const dueFollowups = (STORE.followups || []).filter(followup => {
    const date = followup.nextDate || followup.date || '';
    const status = typeof normalizeLeadStatus === 'function' ? normalizeLeadStatus(followup.status) : String(followup.status || '').toLowerCase();
    return !followup.completed && date && date <= todayDate && !['won', 'lost', 'hold'].includes(status);
  }).length;

  const customerTotals = (STORE.customers || []).reduce((total, customer) => {
    const due = Math.max(0, Number(getCustomerTotals(customer)?.due || 0));
    return { count: total.count + (due > 0 ? 1 : 0), amount: total.amount + due };
  }, { count: 0, amount: 0 });

  const vendorTotals = (STORE.vendors || []).reduce((total, vendor) => {
    const rows = typeof getVendorItemLedger === 'function' ? getVendorItemLedger(vendor.id) : [];
    const due = rows.reduce((sum, row) => sum + Math.max(0, Number(row.due || 0)), 0);
    return { count: total.count + (due > 0 ? 1 : 0), amount: total.amount + due };
  }, { count: 0, amount: 0 });
  const travelAlertCount = typeof getUpcomingTravelRequirementAlerts === 'function'
    ? getUpcomingTravelRequirementAlerts(STORE.packages || [], todayDate, 30).length
    : 0;

  const focusItems = [
    { icon: '📋', label: 'Tasks due', count: dueTasks, detail: dueTasks ? 'Overdue or due today' : 'No urgent tasks', page: 'tasks', color: 'var(--blue)' },
    { icon: '🔔', label: 'Follow-ups', count: dueFollowups, detail: dueFollowups ? 'Ready for a follow-up' : 'All follow-ups are clear', page: 'followups', color: 'var(--purple)' },
    { icon: '🧳', label: 'Travel alerts', count: travelAlertCount, detail: 'Departures in the next 30 days', page: 'packages', color: 'var(--amber)' },
    { icon: '💰', label: 'Customer due', count: customerTotals.count, detail: fmt(customerTotals.amount), page: 'accounts', color: 'var(--red)' },
    { icon: '💸', label: 'Vendor due', count: vendorTotals.count, detail: fmt(vendorTotals.amount), page: 'accounts', color: 'var(--blue)' }
  ].filter(item => typeof canAccessPage !== 'function' || canAccessPage(item.page));

  el.innerHTML = `<div class="dashboard-focus-head"><div><span class="dashboard-focus-eyebrow">YOUR NEXT BEST ACTION</span><h3>Today's Focus</h3></div><span class="dashboard-focus-date">${esc(todayDate)}</span></div>
    <div class="dashboard-focus-grid">${focusItems.map(item => `
      <button type="button" class="dashboard-focus-item" onclick="nav('${item.page}', document.querySelector('[data-page=${item.page}]'))">
        <span class="dashboard-focus-icon" style="color:${item.color}">${item.icon}</span>
        <span class="dashboard-focus-copy"><b>${esc(item.label)}</b><small>${esc(item.detail)}</small></span>
        <span class="dashboard-focus-count" style="color:${item.color}">${item.count}</span>
      </button>`).join('')}</div>`;
}

function renderDashboardFollowupQueue() {
  const panel = $('dashboardFollowupQueue');
  const list = $('dashboardFollowupList');
  if (!panel || !list) return;
  if (typeof canAccessPage === 'function' && !canAccessPage('followups')) {
    panel.style.display = 'none';
    return;
  }
  panel.style.display = '';

  const todayDate = today();
  const endDate = new Date(`${todayDate}T00:00:00`);
  endDate.setDate(endDate.getDate() + 7);
  const endDateString = `${endDate.getFullYear()}-${String(endDate.getMonth() + 1).padStart(2, '0')}-${String(endDate.getDate()).padStart(2, '0')}`;
  const queue = (STORE.followups || []).filter(followup => {
    const date = String(followup.nextDate || followup.date || '');
    const status = typeof normalizeLeadStatus === 'function'
      ? normalizeLeadStatus(followup.status)
      : String(followup.status || '').toLowerCase();
    return !followup.completed && date && date <= endDateString
      && !['won', 'lost', 'hold'].includes(status);
  }).sort((a, b) =>
    String(a.nextDate || a.date || '').localeCompare(String(b.nextDate || b.date || ''))
  ).slice(0, 5);

  if (!queue.length) {
    list.innerHTML = '<div class="dashboard-followup-empty">✅ No overdue or upcoming follow-ups in the next 7 days.</div>';
    return;
  }
  list.innerHTML = queue.map(followup => {
    const dueDate = String(followup.nextDate || followup.date || '');
    const label = dueDate < todayDate ? 'Overdue' : dueDate === todayDate ? 'Due today' : `Due ${dueDate}`;
    const detail = [followup.nextAction || followup.serviceInterest, followup.time].filter(Boolean).join(' · ');
    return `<article class="dashboard-followup-item">
      <span class="dashboard-followup-dot ${dueDate < todayDate ? 'is-overdue' : ''}"></span>
      <div class="dashboard-followup-copy"><b>${esc(followup.name || 'Lead')}</b><small>${esc(detail || 'Follow up')}</small></div>
      <span class="dashboard-followup-due ${dueDate < todayDate ? 'is-overdue' : ''}">${esc(label)}</span>
      ${followup.phone ? `<button type="button" class="btn btn-ghost btn-sm" data-followup-id="${esc(String(followup.id))}" onclick="openDashboardFollowupWhatsApp(this.dataset.followupId, event)" aria-label="WhatsApp ${esc(followup.name || 'lead')}">💬</button>` : ''}
    </article>`;
  }).join('');
}

function openDashboardFollowupWhatsApp(followupId, event) {
  const followup = (STORE.followups || []).find(item => String(item.id) === String(followupId));
  if (!followup) {
    toast('This follow-up is no longer available.', 'error');
    return;
  }
  followWhatsApp(followup.phone, followup.name, event);
}

function renderUpcomingTravelAlerts() {
  const list = $('upcomingTravelList');
  if (!list) return;
  const alerts = typeof getUpcomingTravelRequirementAlerts === 'function'
    ? getUpcomingTravelRequirementAlerts(STORE.packages || [], today(), 30)
    : [];
  const count = $('upcomingTravelCount');
  if (count) count.textContent = `${alerts.length} alert${alerts.length === 1 ? '' : 's'}`;

  if (!alerts.length) {
    list.innerHTML = '<div class="travel-alert-clear"><span>✓</span><div><b>All clear for now</b><small>No upcoming trips need attention in the next 30 days.</small></div></div>';
    return;
  }

  list.innerHTML = alerts.slice(0, 5).map(({ package: pkg, daysUntil, issues }) => `
    <button type="button" class="travel-alert-row" data-package-id="${esc(String(pkg.id))}" onclick="openTravelAlertPackage(this.dataset.packageId)">
      <span class="travel-alert-icon" aria-hidden="true">🧳</span>
      <span class="travel-alert-main">
        <b>${esc(pkg.customerName || pkg.name || 'Travel package')}</b>
        <small>${esc(pkg.name || pkg.refNo || 'Package')} · ${daysUntil === 0 ? 'Departs today' : `Departs in ${daysUntil} day${daysUntil === 1 ? '' : 's'}`}</small>
        <span>${issues.map(esc).join(' · ')}</span>
      </span>
      <span class="travel-alert-open">Open <span aria-hidden="true">→</span></span>
    </button>
  `).join('') + (alerts.length > 5
    ? `<div class="travel-alert-more">${alerts.length - 5} more package${alerts.length - 5 === 1 ? '' : 's'} need attention</div>`
    : '');
}

async function openTravelAlertPackage(packageId) {
  if (typeof canAccessPage === 'function' && !canAccessPage('packages')) {
    toast('You do not have access to Packages.', 'error');
    return;
  }
  const pkg = (STORE.packages || []).find(item => String(item.id) === String(packageId));
  if (!pkg) {
    toast('This package is no longer available.', 'error');
    return;
  }
  await nav('packages', document.querySelector('[data-page=packages]'));
  await viewPackage(pkg.id);
}

/* ==================== UPDATE CHARTS ==================== */
function updateCharts() {
  const allPackages = STORE.packages;

  const types = { Economy: 0, Standard: 0, Premium: 0, Ramadan: 0, Vacation: 0 };
  allPackages.forEach(p => {
    const t = p.packageKind === 'vacation' ? 'Vacation' : p.type || 'Standard';
    if (types[t] !== undefined) types[t]++;
  });

  if ($('legendStandard')) $('legendStandard').textContent = types.Standard;
  if ($('legendEconomy')) $('legendEconomy').textContent = types.Economy;
  if ($('legendPremium')) $('legendPremium').textContent = types.Premium;
  if ($('legendRamadan')) $('legendRamadan').textContent = types.Ramadan;
  if ($('legendVacation')) $('legendVacation').textContent = types.Vacation;

  const donutEl = document.getElementById('typeChart');
  if (donutEl) {
    if (typeChartInstance) typeChartInstance.destroy();
    const total = Object.values(types).reduce((a, b) => a + b, 0);
    const isDark = document.body.classList.contains('dark');
    const emptyColor = isDark ? '#27272a' : '#f0f0f2';

    if (total === 0) {
      typeChartInstance = new Chart(donutEl, {
        type: 'doughnut',
        data: { labels: ['No Data'], datasets: [{ data: [1], backgroundColor: [emptyColor], borderWidth: 0 }] },
        options: { cutout: '72%', plugins: { legend: { display: false }, tooltip: { enabled: false } }, responsive: true, maintainAspectRatio: false }
      });
    } else {
      typeChartInstance = new Chart(donutEl, {
        type: 'doughnut',
        data: {
          labels: ['Standard', 'Economy', 'Premium', 'Ramadan', 'Vacation'],
          datasets: [{ data: [types.Standard, types.Economy, types.Premium, types.Ramadan, types.Vacation], backgroundColor: ['#f97316', '#3b82f6', '#a855f7', '#22c55e', '#06b6d4'], borderWidth: 0, hoverOffset: 8 }]
        },
        options: { cutout: '72%', plugins: { legend: { display: false } }, responsive: true, maintainAspectRatio: false }
      });
    }
  }

  const canvasEl = document.getElementById('progressChart');
  if (canvasEl) {
    if (progressChartInstance) progressChartInstance.destroy();

    const isDark = document.body.classList.contains('dark');
    const gridColor = isDark ? '#27272a' : '#f0f0f2';
    const tickColor = isDark ? '#71717a' : '#a1a1aa';

    const days = Array.from({ length: 30 }, (_, i) => i + 1);
    const counts = days.map(d => {
      const start = new Date();
      start.setDate(start.getDate() - (30 - d));
      const end = new Date(start);
      end.setDate(end.getDate() + 1);
      return allPackages.filter(p => {
        const c = new Date(p.createdAt || 0);
        return c >= start && c < end;
      }).length;
    });

    let cumulative = 0;
    const cumData = counts.map(c => { cumulative += c; return cumulative; });

    const ctx = canvasEl.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 240);
    grad.addColorStop(0, 'rgba(249,115,22,.25)');
    grad.addColorStop(1, 'rgba(249,115,22,0)');

    progressChartInstance = new Chart(canvasEl, {
      type: 'line',
      data: {
        labels: days.map(d => (d === 1 || d % 5 === 0) ? d : ''),
        datasets: [{
          label: 'Total Packages',
          data: cumData,
          borderColor: '#f97316',
          backgroundColor: grad,
          borderWidth: 2.5,
          fill: true,
          tension: .35,
          pointRadius: 0,
          pointHoverRadius: 6,
          pointHoverBackgroundColor: '#f97316',
          pointHoverBorderColor: '#fff',
          pointHoverBorderWidth: 3
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { backgroundColor: '#18181b', padding: 10, cornerRadius: 8, displayColors: false } },
        scales: {
          x: { grid: { display: false }, ticks: { color: tickColor, font: { size: 10, weight: '600' } }, border: { display: false } },
          y: { grid: { color: gridColor, drawBorder: false }, ticks: { color: tickColor, font: { size: 10, weight: '600' }, padding: 8 }, border: { display: false }, beginAtZero: true }
        }
      }
    });
  }
}

/* ============================================================
   ⭐ DASHBOARD RECENT TASKS (Priority Based)
   ============================================================ */
async function renderDashboardTasks() {
  const el = $('dashboardTasksList');
  if (!el) return;

  // ১. টাস্ক লোড করা (যদি আগে থেকে লোড না থাকে)
  if (!window.tasksState || !window.tasksState.tasks || window.tasksState.tasks.length === 0) {
    try {
      const { collection, getDocs } = window.firebaseFns;
      const snap = await getDocs(collection(window.firebaseDB, 'tasks'));
      const allTasks = [];
      snap.forEach(doc => allTasks.push({ ...doc.data(), id: doc.data().id || doc.id }));
      
      if (window.tasksState) {
        window.tasksState.tasks = allTasks;
      } else {
        window.tasksState = { tasks: allTasks };
      }
    } catch (e) {
      console.warn('Dashboard tasks load failed:', e);
    }
  }

  const tasks = (window.tasksState?.tasks || []).filter(t => !t.done);

  if (!tasks.length) {
    el.innerHTML = `<div style="padding:24px;text-align:center;color:var(--text-3);font-size:13px">✅ সব টাস্ক কমপ্লিট! নতুন টাস্ক যোগ করুন।</div>`;
    return;
  }

  // ২. Priority অনুযায়ী সর্ট করা (High → Medium → Low)
  const priorityWeight = { high: 3, medium: 2, low: 1 };
  tasks.sort((a, b) => {
    const pwA = priorityWeight[a.priority || 'medium'] || 2;
    const pwB = priorityWeight[b.priority || 'medium'] || 2;
    if (pwA !== pwB) return pwB - pwA; // High আগে
    return (a.dueDate || '').localeCompare(b.dueDate || ''); // একই প্রায়োরিটি হলে ডেট অনুযায়ী
  });

  // ৩. সর্বোচ্চ ৪টি টাস্ক নেওয়া
  const topTasks = tasks.slice(0, 4);

  // ৪. রেন্ডার করা
  el.innerHTML = topTasks.map(t => {
    const priorityColor = { high: 'var(--red)', medium: 'var(--amber)', low: 'var(--green)' }[t.priority || 'medium'];
    const priorityLabel = { high: '🔴 HIGH', medium: '🟡 MEDIUM', low: '🟢 LOW' }[t.priority || 'medium'];

    // ⭐ Assignee নাম ও ছবি বের করা
    let assignName = 'Unassigned';
    let assignPhoto = '';
    const profiles = window.__userProfiles || {};
    
    if (t.assignedTo === 'both') {
      assignName = 'Both (Team)';
    } else if (t.assignedTo) {
      if (profiles[t.assignedTo]?.name) {
        assignName = profiles[t.assignedTo].name;
        assignPhoto = profiles[t.assignedTo].photo || '';
      } else if (t.assignedTo.includes('@')) {
        assignName = t.assignedTo.split('@')[0];
      } else {
        assignName = t.assignedTo;
      }
    }

    const avatarHtml = assignPhoto
      ? `<img src="${assignPhoto}" style="width:24px;height:24px;border-radius:50%;object-fit:cover">`
      : `<div style="width:24px;height:24px;border-radius:50%;background:linear-gradient(135deg,#f97316,#ea580c);color:#fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800">${(assignName[0]||'?').toUpperCase()}</div>`;

    const dueText = t.dueDate ? formatTaskDateShort(t.dueDate) : 'No date';
    
    // প্রোগ্রেস
    const steps = (t.steps && t.steps.length) ? t.steps : [];
    const completed = t.stepsCompleted || 0;
    const progressPct = steps.length ? Math.round((completed / steps.length) * 100) : 0;

    return `<div class="pkg-row" onclick="openTaskDetail('${t.id}')" style="padding:12px 14px;margin-bottom:8px">
      <span class="pkg-row-dot" style="background:${priorityColor}"></span>
      <div class="pkg-row-info">
        <h4 style="margin-bottom:4px">${esc(t.title || 'Untitled Task')}</h4>
        <div class="meta">
          <span style="display:flex;align-items:center;gap:5px">
            ${avatarHtml}
            <b>${esc(assignName)}</b>
          </span>
          <span>📅 ${dueText}</span>
          <span style="color:${priorityColor};font-weight:700;font-size:10px">${priorityLabel}</span>
        </div>
      </div>
      <div style="text-align:right;flex-shrink:0">
        <div style="font-size:12px;font-weight:800;color:${priorityColor}">${progressPct}%</div>
        <div style="width:60px;height:4px;background:var(--bg-2);border-radius:4px;margin-top:4px;overflow:hidden">
          <div style="width:${progressPct}%;height:100%;background:${priorityColor};border-radius:4px"></div>
        </div>
      </div>
    </div>`;
  }).join('');
}

/* ⭐ Helper: Short Date Format */
function formatTaskDateShort(dateStr) {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    const today = new Date();
    const isToday = d.toDateString() === today.toDateString();
    if (isToday) return 'Today';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  } catch (e) {
    return dateStr;
  }
}