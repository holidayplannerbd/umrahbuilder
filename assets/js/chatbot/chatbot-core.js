/* ============================================================
   UMRAH BUILDER — CHATBOT / CORE
   Chat state, toggle, reset, message helpers, process
   With Gemini AI Fallback + Animated Loading
   ============================================================ */

/* chatState, chatbotHotelListState declared in state.js */

/* ==================== SAVE / LOAD STATE ==================== */
function saveChatState() {
  try {
    localStorage.setItem('umrah_chat_state', JSON.stringify({ ...chatState }));
  } catch (e) {}
}

function loadChatState() {
  try {
    const raw = localStorage.getItem('umrah_chat_state');
    if (raw) chatState = { ...chatState, ...JSON.parse(raw) };
    if (chatState.step === 'custom_rooms') {
      chatState.step = null;
      chatState.rooms = [];
      saveChatState();
    }
  } catch (e) {}
}

/* ==================== TOGGLE CHATBOT ==================== */
function toggleChatbot() {
  const panel = $('chatbotPanel');
  if (!panel) return;
  panel.classList.toggle('act');
  if (panel.classList.contains('act')) {
    setTimeout(() => $('chatbotInput')?.focus(), 300);
  }
}

/* ==================== RESET CHATBOT ==================== */
function chatbotReset() {
  document.getElementById('chatbotRoomConfigMsg')?.remove();
  const wrap = $('chatbotMessages');
  if (!wrap) return;

  wrap.innerHTML = `
    <div class="chatbot-msg bot">
      <div class="chatbot-bubble">
        আসসালামু আলাইকুম! 👋<br>
        আমি আপনার <b>Booking Assistant</b>।<br><br>
        <b>Try করুন:</b><br>
        <i>"makkah ziyarah 8 jon"</i><br>
        <i>"madinah ziyarah 16 jon"</i><br>
        <i>"makkah 3 star hotel list"</i><br>
        <i>"hi kemon acho?"</i>
      </div>
    </div>
    <div class="chatbot-quick-actions">
      <button class="chatbot-quick-btn" onclick="chatbotAsk('hotel')">🏨 Hotel Booking</button>
      <button class="chatbot-quick-btn" onclick="chatbotAsk('hotel_list')">📋 Hotel List</button>
      <button class="chatbot-quick-btn" onclick="chatbotAsk('ziyarah')">★ Ziyarah Car</button>
      <button class="chatbot-quick-btn" onclick="chatbotAsk('business_report')">📊 Business Report</button>
      <button class="chatbot-quick-btn" onclick="chatbotAsk('help')">❓ Help</button>
    </div>
  `;

  chatState = {
    step: null, mode: null, cities: [], star: null, nights: null,
    roomType: null, pax: null, meal: null, rooms: [], results: [],
    transportId: null, ziyarahId: null, pendingListCity: null, ziyarahPax: null
  };
  saveChatState();
}

/* ==================== MESSAGE HELPERS ==================== */
function chatbotAddMessage(text, sender = 'bot') {
  const wrap = $('chatbotMessages');
  if (!wrap) return;
  const div = document.createElement('div');
  div.className = 'chatbot-msg ' + sender;
  div.innerHTML = `<div class="chatbot-bubble">${text}</div>`;
  wrap.appendChild(div);
  wrap.scrollTop = wrap.scrollHeight;
}

function chatbotAddHtml(html) {
  const wrap = $('chatbotMessages');
  if (!wrap) return;
  const div = document.createElement('div');
  div.className = 'chatbot-msg bot';
  div.innerHTML = html;
  wrap.appendChild(div);
  wrap.scrollTop = wrap.scrollHeight;
}

function chatbotAddActions(actions) {
  const wrap = $('chatbotMessages');
  if (!wrap) return;
  const div = document.createElement('div');
  div.className = 'chatbot-msg bot chatbot-msg-actions';
  div.innerHTML = `<div class="chatbot-actions-block">
    ${actions.map(a => `<button class="chatbot-action-btn ${a.type || 'secondary'}" onclick="${a.onclick}">${a.icon ? `<span style="margin-right:6px">${a.icon}</span>` : ''}${a.label}</button>`).join('')}
  </div>`;
  wrap.appendChild(div);
  wrap.scrollTop = wrap.scrollHeight;
}

/* ==================== AI FALLBACK HELPER (with animated dots) ==================== */
function chatbotTryAI(text) {
  /* Check Gemini config */
  if (typeof GEMINI_CONFIG === 'undefined' || !GEMINI_CONFIG.enabled || !GEMINI_CONFIG.apiKey) {
    return false;
  }

  const thinkingId = 'ai-think-' + Date.now();
  chatbotAddHtml(`<div class="chatbot-bubble" id="${thinkingId}">
    <span class="ai-dots"><span></span><span></span><span></span></span>
    <span style="color:var(--text-3);font-size:13px;vertical-align:middle">AI ভাবছে...</span>
  </div>`);

  callGeminiAPI(text).then(aiResponse => {
    const el = document.getElementById(thinkingId);
    if (el) {
      el.outerHTML = `<div class="chatbot-bubble">${esc(aiResponse).replace(/\n/g, '<br>')}</div>`;
    }
    const wrap = $('chatbotMessages');
    if (wrap) wrap.scrollTop = wrap.scrollHeight;
  }).catch(e => {
    console.warn('Gemini AI failed:', e);
    const el = document.getElementById(thinkingId);
    if (el) {
      el.outerHTML = `<div class="chatbot-bubble">দুঃখিত, AI সাময়িকভাবে কাজ করছে না 😔<br><br>Try করুন:<br><i>"makkah ziyarah 8 jon"</i><br><i>"customer due"</i></div>`;
    }
  });

  return true;
}

/* ==================== SEND MESSAGE ==================== */
function chatbotSend() {
  const input = $('chatbotInput');
  const text = input.value.trim();
  if (!text) return;

  chatbotAddMessage(esc(text), 'user');
  input.value = '';
  setTimeout(() => chatbotProcess(text), 400);
}

/* ==================== ASK (quick commands) ==================== */
function chatbotAsk(command) {
  if (command === 'help') {
    chatbotAddHtml(`<div class="chatbot-bubble"><b>🤖 আমি যা করতে পারি:</b><br><br><b>1. Hotel List:</b><br><i>"makkah 3 star hotel list"</i><br><br><b>2. Ziyarah Car Calculation:</b><br><i>"makkah ziyarah 8 jon"</i><br><i>"madinah ziyarah 16 jon"</i><br><br><b>3. নির্দিষ্ট Hotel:</b><br><i>"swissotel price"</i><br><br><b>4. AI Chat:</b><br>যেকোনো প্রশ্ন লিখুন — AI উত্তর দেবে 🤖</div>`);
    return;
  }

  if (command === 'business_report') {
    chatbotShowBusinessReport();
    return;
  }

  if (command === 'hotel') {
    chatState = { ...chatState, step: 'ask_cities', mode: 'hotel' };
    saveChatState();
    chatbotAddHtml(`<div class="chatbot-bubble">🏨 <b>Hotel Booking</b><br><br>কোন শহর?<div class="chatbot-options"><button class="chatbot-option-btn" onclick="chatbotPick('city','makkah')">🕌 Makkah</button><button class="chatbot-option-btn" onclick="chatbotPick('city','madinah')">🕌 Madinah</button><button class="chatbot-option-btn" onclick="chatbotPick('city','both')">🕌 Both</button></div></div>`);
    return;
  }

  if (command === 'hotel_list') {
    chatState.step = 'ask_list_city';
    chatState.mode = 'hotel_list';
    saveChatState();
    chatbotAddHtml(`<div class="chatbot-bubble">📋 <b>Hotel List</b><br><br>কোন শহরের?<div class="chatbot-options"><button class="chatbot-option-btn" onclick="chatbotListCity('makkah')">🕌 Makkah</button><button class="chatbot-option-btn" onclick="chatbotListCity('madinah')">🕌 Madinah</button></div></div>`);
    return;
  }

  if (command === 'ziyarah') {
    const ziyarahList = STORE.ziyarah;
    if (!ziyarahList.length) {
      chatbotAddHtml('<div class="chatbot-bubble">★ কোনো Ziyarah Master Data নেই। Dashboard → Ziyarah-এ add করুন।</div>');
      return;
    }
    chatState.mode = 'ziyarah';
    chatState.step = 'ziyarah_select';
    saveChatState();
    chatbotAddHtml(`<div class="chatbot-bubble">★ <b>Ziyarah</b> — কোনটা?</div><div class="chatbot-list">${ziyarahList.map((z, i) => `<div class="chatbot-list-item" onclick="chatbotPickZiyarah(${z.id})"><div class="info"><div class="name">${i + 1}. ${esc(z.name)}</div><div class="meta">${esc(z.city)}${z.duration ? ' · ' + esc(z.duration) : ''}</div></div></div>`).join('')}</div>`);
    return;
  }
}

/* ==================== BUSINESS REPORT ==================== */
function chatbotBusinessTimestamp(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value.toDate === 'function') value = value.toDate();
  else if (value && Number.isFinite(value.seconds)) return value.seconds * 1000;

  if (typeof value === 'string' && /^\d{10,13}$/.test(value.trim())) {
    const numeric = Number(value);
    return value.trim().length <= 10 ? numeric * 1000 : numeric;
  }
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

function chatbotPaymentHasPackage(payment) {
  return payment.packageId !== undefined
    && payment.packageId !== null
    && String(payment.packageId).trim() !== '';
}

function chatbotBusinessMonth(offset) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const end = new Date(now.getFullYear(), now.getMonth() + offset + 1, 1);
  return {
    start: start.getTime(),
    end: end.getTime(),
    label: start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  };
}

function chatbotBusinessPeriodMetrics(period, packages, activePackageIds, customers, vendors, toNumber) {
  const packageDate = p => chatbotBusinessTimestamp(p.createdAt);
  const periodPackages = packages.filter(p => {
    const createdAt = packageDate(p);
    return createdAt !== null && createdAt >= period.start && createdAt < period.end;
  });
  const activePeriodPackages = periodPackages.filter(p => {
    const status = String(p.status || '').toLowerCase();
    return status !== 'cancelled' && status !== 'canceled';
  });

  const packageValue = activePeriodPackages.reduce((sum, p) => sum + toNumber(p.grandTotal), 0);
  const paidSales = activePeriodPackages
    .filter(p => String(p.status || '').toLowerCase() === 'paid')
    .reduce((sum, p) => sum + toNumber(p.grandTotal), 0);
  const projectedProfit = activePeriodPackages.reduce((sum, p) => {
    return sum + toNumber(p.grandTotal) - toNumber(getPackageVendorCost(p))
      - toNumber(p.vatAmount) - toNumber(p.serviceFeeAmount);
  }, 0);

  let customerCollected = 0;
  let unallocatedCustomerCollected = 0;
  customers.forEach(customer => {
    (customer.payments || []).forEach(payment => {
      const createdAt = chatbotBusinessTimestamp(payment.createdAt);
      if (createdAt === null || createdAt < period.start || createdAt >= period.end) return;
      if (activePackageIds.has(String(payment.packageId))) {
        customerCollected += Math.max(0, toNumber(payment.amount));
      } else if (!chatbotPaymentHasPackage(payment)) {
        unallocatedCustomerCollected += Math.max(0, toNumber(payment.amount));
      }
    });
  });
  activePeriodPackages.forEach(p => {
    const advance = getPackageAdvance(p);
    const createdAt = packageDate(p);
    if (advance <= 0 || p.id === undefined || p.id === null
      || createdAt === null || createdAt < period.start || createdAt >= period.end) return;
    const advanceRecorded = customers.some(customer =>
      (customer.payments || []).some(payment =>
        String(payment.packageId) === String(p.id) && payment.isAdvance
      )
    );
    if (!advanceRecorded) customerCollected += advance;
  });

  let vendorPaid = 0;
  let unallocatedVendorPaid = 0;
  vendors.forEach(vendor => {
    (vendor.payments || []).forEach(payment => {
      const createdAt = chatbotBusinessTimestamp(payment.createdAt);
      if (createdAt === null || createdAt < period.start || createdAt >= period.end) return;
      if (activePackageIds.has(String(payment.packageId))) {
        vendorPaid += Math.max(0, toNumber(payment.amount));
      } else if (!chatbotPaymentHasPackage(payment)) {
        unallocatedVendorPaid += Math.max(0, toNumber(payment.amount));
      }
    });
  });

  return {
    packageCount: periodPackages.length,
    packageValue,
    paidSales,
    customerCollected,
    unallocatedCustomerCollected,
    vendorPaid,
    unallocatedVendorPaid,
    projectedProfit
  };
}

function chatbotShowBusinessReport() {
  const packages = STORE.packages || [];
  const customers = STORE.customers || [];
  const vendors = STORE.vendors || [];
  const activePackages = packages.filter(p => {
    const status = String(p.status || '').toLowerCase();
    return status !== 'cancelled' && status !== 'canceled';
  });
  const activePackageIds = new Set(activePackages
    .filter(p => p.id !== undefined && p.id !== null)
    .map(p => String(p.id)));
  const toNumber = value => {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  };
  const currency = value => `৳${toNumber(value).toLocaleString()}`;
  const packageValue = activePackages.reduce((sum, p) => sum + toNumber(p.grandTotal), 0);
  const paidSales = activePackages
    .filter(p => String(p.status || '').toLowerCase() === 'paid')
    .reduce((sum, p) => sum + toNumber(p.grandTotal), 0);
  const vendorCost = activePackages.reduce((sum, p) => sum + toNumber(getPackageVendorCost(p)), 0);
  const projectedProfit = activePackages.reduce((sum, p) => {
    return sum + toNumber(p.grandTotal) - toNumber(getPackageVendorCost(p))
      - toNumber(p.vatAmount) - toNumber(p.serviceFeeAmount);
  }, 0);

  let customerCollected = 0;
  let unallocatedCustomerCollected = 0;
  customers.forEach(customer => {
    (customer.payments || []).forEach(payment => {
      if (activePackageIds.has(String(payment.packageId))) {
        customerCollected += Math.max(0, toNumber(payment.amount));
      } else if (!chatbotPaymentHasPackage(payment)) {
        unallocatedCustomerCollected += Math.max(0, toNumber(payment.amount));
      }
    });
  });
  activePackages.forEach(p => {
    const advance = getPackageAdvance(p);
    if (advance <= 0 || p.id === undefined || p.id === null) return;
    const advanceRecorded = customers.some(customer =>
      (customer.payments || []).some(payment =>
        String(payment.packageId) === String(p.id) && payment.isAdvance
      )
    );
    if (!advanceRecorded) customerCollected += advance;
  });

  let vendorPaid = 0;
  let unallocatedVendorPaid = 0;
  vendors.forEach(vendor => {
    (vendor.payments || []).forEach(payment => {
      if (activePackageIds.has(String(payment.packageId))) {
        vendorPaid += Math.max(0, toNumber(payment.amount));
      } else if (!chatbotPaymentHasPackage(payment)) {
        unallocatedVendorPaid += Math.max(0, toNumber(payment.amount));
      }
    });
  });

  const statusCounts = {};
  packages.forEach(p => {
    const status = String(p.status || 'Draft');
    statusCounts[status] = (statusCounts[status] || 0) + 1;
  });
  const stageGroups = [
    ['Draft', ['Draft']],
    ['Quoted', ['Quoted']],
    ['Follow-up', ['Follow-up']],
    ['Confirmed / processing', ['Confirmed', 'Visa Processing', 'Ticketed']],
    ['Paid / completed', ['Paid', 'Completed', 'Travelled']],
    ['Cancelled', ['Cancelled', 'Canceled']]
  ];
  const groupedStatuses = new Set();
  const stageSummary = stageGroups.map(([label, statuses]) => {
    statuses.forEach(status => groupedStatuses.add(status));
    const count = statuses.reduce((sum, status) => sum + (statusCounts[status] || 0), 0);
    return `<div class="business-report-stage"><strong>${count}</strong><span>${esc(label)}</span></div>`;
  });
  const otherStatusCount = Object.entries(statusCounts)
    .filter(([status]) => !groupedStatuses.has(status))
    .reduce((sum, [, count]) => sum + count, 0);
  if (otherStatusCount) {
    stageSummary.push(`<div class="business-report-stage"><strong>${otherStatusCount}</strong><span>Other status</span></div>`);
  }

  const currentMonth = chatbotBusinessMonth(0);
  const previousMonth = chatbotBusinessMonth(-1);
  const activeIds = new Set(activePackageIds);
  const currentMetrics = chatbotBusinessPeriodMetrics(currentMonth, packages, activeIds, customers, vendors, toNumber);
  const previousMetrics = chatbotBusinessPeriodMetrics(previousMonth, packages, activeIds, customers, vendors, toNumber);
  const comparisonLine = (label, current, previous, isCurrency) => {
    const delta = current - previous;
    const format = value => isCurrency ? currency(value) : toNumber(value).toLocaleString();
    const change = delta === 0 ? 'No change' : `${delta > 0 ? '↑ +' : '↓ -'}${format(Math.abs(delta))}`;
    const percent = previous > 0 ? ` (${((delta / previous) * 100).toFixed(1)}%)` : '';
    const trend = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
    return `<div class="business-report-compare-row">
      <span class="business-report-compare-label">${esc(label)}</span>
      <div class="business-report-compare-values">
        <strong>${format(current)}</strong><small>vs ${format(previous)}</small>
        <span class="business-report-trend ${trend}">${change}${percent}</span>
      </div>
    </div>`;
  };

  const todayStr = today();
  const daysLate = dueDate => {
    const due = new Date(`${dueDate}T00:00:00`).getTime();
    const todayTime = new Date(`${todayStr}T00:00:00`).getTime();
    return Number.isFinite(due) && Number.isFinite(todayTime)
      ? Math.floor((todayTime - due) / 86400000)
      : 0;
  };
  const inactivePackageStatuses = ['confirmed', 'paid', 'travelled', 'completed', 'cancelled', 'canceled'];
  const overdueItems = [];
  (STORE.followups || []).forEach(lead => {
    const isOpen = typeof isLeadOpen === 'function'
      ? isLeadOpen(lead)
      : !lead.completed && !['won', 'lost', 'hold'].includes(String(lead.status || 'new').toLowerCase());
    const dueDate = lead.nextDate || lead.date || '';
    const lateDays = dueDate ? daysLate(dueDate) : 0;
    if (!isOpen || lateDays < 1) return;
    const priority = String(lead.priority || 'medium').toLowerCase();
    overdueItems.push({
      type: 'Lead',
      name: lead.name || 'Unnamed lead',
      phone: lead.phone || '',
      dueDate,
      lateDays,
      priorityRank: priority === 'high' ? 0 : priority === 'low' ? 2 : 1,
      value: toNumber(lead.estimatedValue),
      owner: (TEAM_MEMBERS || []).find(member => String(member.id) === String(lead.assignedTo || ''))?.name || ''
    });
  });
  packages.forEach(p => {
    const status = String(p.status || '');
    const normalizedStatus = status.toLowerCase();
    const dueDate = p.followupDate || (status === 'Follow-up' ? todayStr : '');
    const needsFollowup = status === 'Follow-up'
      || (dueDate && !inactivePackageStatuses.includes(normalizedStatus));
    const lateDays = dueDate ? daysLate(dueDate) : 0;
    if (!needsFollowup || lateDays < 1) return;
    overdueItems.push({
      type: 'Package',
      name: p.customerName || p.name || 'Unnamed package',
      phone: p.customerPhone || '',
      dueDate,
      lateDays,
      priorityRank: 1,
      value: toNumber(p.grandTotal),
      owner: ''
    });
  });
  overdueItems.sort((a, b) => a.priorityRank - b.priorityRank
    || b.lateDays - a.lateDays || b.value - a.value);

  const customerDue = Math.max(0, packageValue - customerCollected);
  const vendorDue = Math.max(0, vendorCost - vendorPaid);
  const profitMargin = packageValue > 0 ? (projectedProfit / packageValue) * 100 : 0;
  const overdueSummary = overdueItems.length
    ? overdueItems.slice(0, 5).map(item =>
      `<div class="business-report-overdue-item">
        <div class="business-report-overdue-head">
          <span class="business-report-type">${esc(item.type)}</span>
          <b>${esc(item.name)}</b>
          <span class="business-report-late">${item.lateDays}d overdue</span>
        </div>
        <div class="business-report-overdue-meta">
          <span>${esc(item.dueDate)}</span>${item.phone ? `<span>☎ ${esc(item.phone)}</span>` : ''}
          ${item.owner ? `<span>👤 ${esc(item.owner)}</span>` : ''}${item.value ? `<span>${currency(item.value)}</span>` : ''}
        </div>
      </div>`
    ).join('')
    : 'কোনো overdue follow-up নেই।';
  const summary = !activePackages.length
    ? 'এখন কোনো active package নেই।'
    : customerDue > vendorDue
      ? `Customer collection-এর তুলনায় বাকি বেশি — customer due ${currency(customerDue)}।`
      : vendorDue > customerDue
        ? `Vendor commitment বেশি — vendor due ${currency(vendorDue)}।`
        : 'Customer ও vendor outstanding প্রায় সমান।';

  chatbotAddHtml(`<div class="chatbot-bubble full-width business-report">
    <div class="business-report-header">
      <div><span class="business-report-eyebrow">LIVE BUSINESS SNAPSHOT</span><h3>📊 Business Analysis</h3></div>
      <time>${new Date().toLocaleDateString()}</time>
    </div>
    <div class="business-report-summary"><span>QUICK READ</span><strong>${summary}</strong></div>
    <div class="business-report-section">
      <div class="business-report-section-title">📦 Package overview <span>${packages.length} total</span></div>
      <div class="business-report-kpis">
        <div class="business-report-kpi featured"><span>Active package value</span><strong>${currency(packageValue)}</strong><small>${activePackages.length} active packages</small></div>
        <div class="business-report-kpi"><span>Paid-status sales</span><strong>${currency(paidSales)}</strong><small>Paid status only</small></div>
        <div class="business-report-kpi"><span>Customer collected</span><strong>${currency(customerCollected)}</strong><small>Linked active packages</small></div>
        <div class="business-report-kpi"><span>Unallocated customer payments</span><strong>${currency(unallocatedCustomerCollected)}</strong><small>Not assigned to a package</small></div>
        <div class="business-report-kpi"><span>Estimated customer due</span><strong>${currency(customerDue)}</strong><small>Current outstanding</small></div>
      </div>
    </div>
    <div class="business-report-section">
      <div class="business-report-section-title">💼 Cost &amp; profit</div>
      <div class="business-report-kpis">
        <div class="business-report-kpi"><span>Vendor cost</span><strong>${currency(vendorCost)}</strong><small>Active packages</small></div>
        <div class="business-report-kpi"><span>Vendor paid</span><strong>${currency(vendorPaid)}</strong><small>Linked active packages</small></div>
        <div class="business-report-kpi"><span>Unallocated vendor payments</span><strong>${currency(unallocatedVendorPaid)}</strong><small>Not assigned to a package</small></div>
        <div class="business-report-kpi"><span>Estimated vendor due</span><strong>${currency(vendorDue)}</strong><small>Current outstanding</small></div>
        <div class="business-report-kpi profit"><span>Projected net profit</span><strong>${currency(projectedProfit)}</strong><small>${profitMargin.toFixed(1)}% margin</small></div>
      </div>
    </div>
    <div class="business-report-section">
      <div class="business-report-section-title">🧭 Package stages <span>Current status snapshot</span></div>
      <div class="business-report-stages">${stageSummary.join('')}</div>
      <div class="business-report-note">এটি বর্তমান status-এর snapshot; status history না থাকায় historical conversion rate নয়।</div>
    </div>
    <div class="business-report-section">
      <div class="business-report-section-title">📆 ${currentMonth.label} <span>vs ${previousMonth.label}</span></div>
      <div class="business-report-comparison">
    ${comparisonLine('Packages created', currentMetrics.packageCount, previousMetrics.packageCount, false)}
    ${comparisonLine('Active package value', currentMetrics.packageValue, previousMetrics.packageValue, true)}
    ${comparisonLine('Paid-status package value', currentMetrics.paidSales, previousMetrics.paidSales, true)}
    ${comparisonLine('Customer collections (linked)', currentMetrics.customerCollected, previousMetrics.customerCollected, true)}
    ${comparisonLine('Unallocated customer payments', currentMetrics.unallocatedCustomerCollected, previousMetrics.unallocatedCustomerCollected, true)}
    ${comparisonLine('Vendor payments (linked)', currentMetrics.vendorPaid, previousMetrics.vendorPaid, true)}
    ${comparisonLine('Unallocated vendor payments', currentMetrics.unallocatedVendorPaid, previousMetrics.unallocatedVendorPaid, true)}
    ${comparisonLine('Projected profit', currentMetrics.projectedProfit, previousMetrics.projectedProfit, true)}
      </div>
    </div>
    <div class="business-report-section">
      <div class="business-report-section-title">⏰ Overdue follow-ups <span class="business-report-count">${overdueItems.length}</span></div>
      <div class="business-report-overdue-list">${overdueSummary}</div>
    </div>
    <details class="business-report-method">
      <summary>How these numbers are calculated</summary>
      <p>Cancelled packages বাদ। Customer collection ও vendor paid-এ active package-এর linked payments ধরা হয়েছে; packageId ছাড়া payments আলাদা unallocated totals-এ দেখানো হয় এবং active-package due-তে বরাদ্দ করা হয় না। Unrecorded advance একবার যোগ করা হয়। Monthly payments payment creation date অনুযায়ী; date না থাকা record monthly comparison-এ বাদ। Paid-status value বর্তমান status-ভিত্তিক; status history না থাকায় payment conversion date নয়। Projected profit থেকে vendor cost, VAT ও service fee বাদ; refund অন্তর্ভুক্ত নয়।</p>
    </details>
  </div>`);
}

/* ==================== PROCESS USER INPUT ==================== */
function chatbotProcess(rawText) {
  const text = String(rawText || '').toLowerCase();

  if (/(business\s+report|analytics|analysis|summary|report|রিপোর্ট|এনালাইটিক্স|অ্যানালিটিক্স|সারাংশ|বিশ্লেষণ|ব্যবসার\s+(?:অবস্থা|রিপোর্ট))/i.test(text)) {
    chatbotShowBusinessReport();
    return;
  }

  /* Step-based flow */
  if (chatState.step) {
    chatbotHandleStep(text);
    return;
  }

  /* 1. Exact hotel name match */
  const allHotels = [...STORE.makkahHotels, ...STORE.madinahHotels];
  for (const h of allHotels) {
    if (text.includes(h.name.toLowerCase())) {
      const city = h.cityType === 'makkah' ? 'makkah' : 'madinah';
      chatbotHotelDetail(h.id, city);
      return;
    }
  }

  /* 2. Ziyarah with city + pax */
  const ziyarahMatch = text.match(/(makkah|madinah|মক্কা|মদিনা)\s*(ziyarah|জিয়ারাহ|ziyara|ziyarat)/i);
  if (ziyarahMatch) {
    const city = /makkah|মক্কা/i.test(ziyarahMatch[1]) ? 'Makkah' : 'Madinah';
    const z = STORE.ziyarah.find(x => x.city === city);
    if (!z) {
      chatbotAddHtml(`<div class="chatbot-bubble">😔 ${city} Ziyarah Master Data নেই। Dashboard → Ziyarah-এ add করুন।</div>`);
      return;
    }
    const paxMatch = text.match(/(\d+)\s*(?:jon|jan|manush|প্যাক্স|pax|person|জন|people|adult)/i);
    if (paxMatch) {
      chatState.ziyarahId = z.id;
      chatbotZiyarahPax(parseInt(paxMatch[1]));
      return;
    }
    chatbotPickZiyarah(z.id);
    return;
  }

  /* 3. Hotel list */
  if (/(hotel|হোটেল)\s*(list|লিস্ট)/i.test(text) || /list\s*(hotel|হোটেল)/i.test(text)) {
    const cityMatch = text.match(/(makkah|madinah|মক্কা|মদিনা)/i);
    if (cityMatch) {
      const city = /makkah|মক্কা/i.test(cityMatch[0]) ? 'makkah' : 'madinah';
      const starMatch = text.match(/(\d)\s*star/i);
      if (starMatch) { chatbotListStar(city, parseInt(starMatch[1])); return; }
      chatbotListCity(city);
      return;
    }
    chatbotAsk('hotel_list');
    return;
  }

  /* 4. Star + city list */
  const starCityMatch = text.match(/(makkah|madinah|মক্কা|মদিনা).*?(\d)\s*star/i);
  if (starCityMatch) {
    const city = /makkah|মক্কা/i.test(starCityMatch[1]) ? 'makkah' : 'madinah';
    chatbotListStar(city, parseInt(starCityMatch[2]));
    return;
  }

  /* 5. General hotel booking */
  if (/hotel|হোটেল/i.test(text)) {
    const hasMakkah = /makkah|মক্কা/i.test(text);
    const hasMadinah = /madinah|মদিনা/i.test(text);
    const nightsMatch = text.match(/(\d+)\s*(?:rat|night|raat|রাত|nights)/i);
    const paxMatch = text.match(/(\d+)\s*(?:pax|person|manush|জন|people|adult)/i);
    const starMatch = text.match(/(\d)\s*star|(\d)\s*⭐/i);

    if ((hasMakkah || hasMadinah) && nightsMatch && paxMatch) {
      const nights = parseInt(nightsMatch[1]);
      const pax = parseInt(paxMatch[1]);
      const star = starMatch ? parseInt(starMatch[1] || starMatch[2]) : null;

      chatState.mode = 'hotel';
      chatState.nights = nights;
      chatState.pax = pax;
      chatState.star = star;
      chatState.cities = [];
      if (hasMakkah) chatState.cities.push('makkah');
      if (hasMadinah) chatState.cities.push('madinah');
      chatState.results = [];
      chatState.rooms = [];

      if (/quad/i.test(text)) chatState.roomType = 'quad';
      else if (/triple/i.test(text)) chatState.roomType = 'triple';
      else if (/double/i.test(text)) chatState.roomType = 'double';
      else if (/single/i.test(text)) chatState.roomType = 'single';

      if (/full\s*board/i.test(text)) chatState.meal = 'full_board';
      else if (/half\s*board/i.test(text)) chatState.meal = 'half_board';
      else if (/breakfast/i.test(text)) chatState.meal = 'breakfast';
      else if (/room\s*only/i.test(text)) chatState.meal = 'room_only';

      saveChatState();

      if (!chatState.roomType) {
        chatState.step = 'ask_roomType';
        saveChatState();
        chatbotAddHtml(`<div class="chatbot-bubble">✅ <b>${nights} nights · ${pax} pax</b>${star ? ' · ' + star + '⭐' : ''}<br><br>Room distribution?<div class="chatbot-options"><button class="chatbot-option-btn" onclick="chatbotRoomMode('auto')">🤖 Auto</button><button class="chatbot-option-btn" onclick="chatbotRoomMode('custom')">✏️ Custom</button></div></div>`);
        return;
      }
      chatbotExecuteHotel();
      return;
    }
    chatbotAsk('hotel');
    return;
  }

  /* 6. Just "ziyarah" */
  if (/ziyarah|জিয়ারাহ|ziyara|ziyarat/i.test(text)) {
    chatbotAsk('ziyarah');
    return;
  }

  /* ⭐ 7. AI FALLBACK (Gemini) */
  if (chatbotTryAI(rawText)) {
    return;
  }

  /* 8. Final fallback (no AI) */
  chatbotAddHtml(`<div class="chatbot-bubble">আমি ঠিক বুঝতে পারিনি 🤔<br><br><div class="chatbot-options"><button class="chatbot-option-btn" onclick="chatbotAsk('hotel')">🏨 Hotel Booking</button><button class="chatbot-option-btn" onclick="chatbotAsk('hotel_list')">📋 Hotel List</button><button class="chatbot-option-btn" onclick="chatbotAsk('ziyarah')">★ Ziyarah Car</button></div></div>`);
}

/* ==================== HANDLE STEP INPUT ==================== */
function chatbotHandleStep(text) {
  const step = chatState.step;

  if (step === 'ask_list_star') {
    const m = text.match(/(\d)/);
    if (m) { chatbotListStar(chatState.pendingListCity, parseInt(m[1])); return; }
    if (/all|সব/i.test(text)) { chatbotListStar(chatState.pendingListCity, 'all'); return; }
  }

  if (step === 'ask_cities') {
    if (/makkah|মক্কা/i.test(text)) { chatState.cities = ['makkah']; chatState.step = 'ask_star'; saveChatState(); chatbotAskStar(); return; }
    if (/madinah|মদিনা/i.test(text)) { chatState.cities = ['madinah']; chatState.step = 'ask_star'; saveChatState(); chatbotAskStar(); return; }
    if (/both|দুটো/i.test(text)) { chatState.cities = ['makkah', 'madinah']; chatState.step = 'ask_star'; saveChatState(); chatbotAskStar(); return; }
  }

  if (step === 'ask_star') {
    const m = text.match(/(\d)/);
    if (m) { chatState.star = parseInt(m[1]); chatState.step = 'ask_nights'; saveChatState(); chatbotAskNights(); return; }
  }

  if (step === 'ask_nights') {
    const m = text.match(/(\d+)/);
    if (m) { chatState.nights = parseInt(m[1]); chatState.step = 'ask_pax'; saveChatState(); chatbotAskPax(); return; }
  }

  if (step === 'ask_pax') {
    const m = text.match(/(\d+)/);
    if (m) { chatState.pax = parseInt(m[1]); chatState.step = 'ask_roomType'; saveChatState(); chatbotAskRoomMode(); return; }
  }

  if (step === 'ask_roomType') {
    if (/quad/i.test(text)) chatState.roomType = 'quad';
    else if (/triple/i.test(text)) chatState.roomType = 'triple';
    else if (/double/i.test(text)) chatState.roomType = 'double';
    else if (/single/i.test(text)) chatState.roomType = 'single';
    if (chatState.roomType) { chatState.step = 'ask_meal'; saveChatState(); chatbotAskMeal(); return; }
  }

  if (step === 'ask_meal') {
    if (/full/i.test(text)) chatState.meal = 'full_board';
    else if (/half/i.test(text)) chatState.meal = 'half_board';
    else if (/break|ব্রেক/i.test(text)) chatState.meal = 'breakfast';
    else if (/room|only|না/i.test(text)) chatState.meal = 'room_only';
    if (chatState.meal) { chatbotExecuteHotel(); return; }
  }

  if (step === 'ziyarah_pax') {
    const m = text.match(/(\d+)/);
    if (m) { chatbotZiyarahPax(parseInt(m[1])); return; }
  }

  if (step === 'ziyarah_select') {
    const m = text.match(/(\d+)/);
    if (m) {
      const list = STORE.ziyarah;
      const idx = parseInt(m[1]) - 1;
      if (list[idx]) { chatbotPickZiyarah(list[idx].id); return; }
    }
  }

  /* ⭐ Unknown input at step → try AI */
  if (chatbotTryAI(text)) {
    return;
  }

  chatbotAddHtml(`<div class="chatbot-bubble">দয়া করে option select করুন।</div>`);
}

/* ==================== ASK HELPERS ==================== */
function chatbotAskRoomMode() {
  chatbotAddHtml(`<div class="chatbot-bubble">Room distribution?<div class="chatbot-options"><button class="chatbot-option-btn" onclick="chatbotRoomMode('auto')">🤖 Auto</button><button class="chatbot-option-btn" onclick="chatbotRoomMode('custom')">✏️ Custom</button></div></div>`);
}

function chatbotAskStar() {
  chatbotAddHtml(`<div class="chatbot-bubble">কত স্টার?<div class="chatbot-options"><button class="chatbot-option-btn" onclick="chatbotPick('star',3)">3⭐</button><button class="chatbot-option-btn" onclick="chatbotPick('star',4)">4⭐</button><button class="chatbot-option-btn" onclick="chatbotPick('star',5)">5⭐</button><button class="chatbot-option-btn" onclick="chatbotPick('star','all')">All</button></div></div>`);
}

function chatbotAskNights() {
  chatbotAddHtml(`<div class="chatbot-bubble">কত রাত?<div class="chatbot-options"><button class="chatbot-option-btn" onclick="chatbotPick('nights',3)">3</button><button class="chatbot-option-btn" onclick="chatbotPick('nights',5)">5</button><button class="chatbot-option-btn" onclick="chatbotPick('nights',7)">7</button><button class="chatbot-option-btn" onclick="chatbotPick('nights',10)">10</button><button class="chatbot-option-btn" onclick="chatbotPick('nights',14)">14</button></div></div>`);
}

function chatbotAskPax() {
  chatbotAddHtml(`<div class="chatbot-bubble">কতজন?<div class="chatbot-options"><button class="chatbot-option-btn" onclick="chatbotPick('pax',2)">2</button><button class="chatbot-option-btn" onclick="chatbotPick('pax',3)">3</button><button class="chatbot-option-btn" onclick="chatbotPick('pax',4)">4</button><button class="chatbot-option-btn" onclick="chatbotPick('pax',5)">5</button><button class="chatbot-option-btn" onclick="chatbotPick('pax',8)">8</button></div></div>`);
}

function chatbotAskMeal() {
  chatbotAddHtml(`<div class="chatbot-bubble">Meal?<div class="chatbot-options"><button class="chatbot-option-btn" onclick="chatbotPick('meal','room_only')">Room Only</button><button class="chatbot-option-btn" onclick="chatbotPick('meal','breakfast')">🍳 Breakfast</button><button class="chatbot-option-btn" onclick="chatbotPick('meal','half_board')">🍱 Half Board</button><button class="chatbot-option-btn" onclick="chatbotPick('meal','full_board')">🍽️ Full Board</button></div></div>`);
}

/* ==================== PICK (button clicks) ==================== */
function chatbotPick(field, value) {
  if (field === 'city') {
    if (value === 'makkah') chatState.cities = ['makkah'];
    else if (value === 'madinah') chatState.cities = ['madinah'];
    else chatState.cities = ['makkah', 'madinah'];
    chatState.step = 'ask_star';
    saveChatState();
    chatbotAskStar();
    return;
  }
  if (field === 'star') { chatState.star = value; chatState.step = 'ask_nights'; saveChatState(); chatbotAskNights(); return; }
  if (field === 'nights') { chatState.nights = value; chatState.step = 'ask_pax'; saveChatState(); chatbotAskPax(); return; }
  if (field === 'pax') { chatState.pax = value; chatState.step = 'ask_roomType'; saveChatState(); chatbotAskRoomMode(); return; }
  if (field === 'roomType') { chatState.roomType = value; chatState.step = 'ask_meal'; saveChatState(); chatbotAskMeal(); return; }
  if (field === 'meal') { chatState.meal = value; chatbotExecuteHotel(); return; }
}

/* ==================== OUTSIDE CLICK ==================== */
document.addEventListener('click', e => {
  const panel = $('chatbotPanel');
  const fab = $('chatbotFab');
  if (!panel || !fab) return;
  if (!panel.classList.contains('act')) return;
  if (panel.contains(e.target) || fab.contains(e.target)) return;

  // ⭐ বাটন বা ইন্টারঅ্যাক্টিভ এলিমেন্টে ক্লিক হলে প্যানেল বন্ধ হবে না
  const tag = (e.target.tagName || '').toLowerCase();
  if (['select', 'option', 'input', 'textarea', 'button', 'a', 'label'].includes(tag)) return;
  
  // ⭐ চ্যাটবটের ভেতরের যেকোনো ক্লিকেবল এলিমেন্টে ক্লিক হলে প্যানেল বন্ধ হবে না
  if (e.target.closest('.chatbot-messages')) return;
  if (e.target.closest('.chatbot-options')) return;
  if (e.target.closest('.chatbot-room-config')) return;
  if (e.target.closest('.chatbot-actions-block')) return;
  if (e.target.closest('.chatbot-load-more')) return; // ⭐ Load More বাটন
  if (e.target.closest('.chatbot-hotel-card')) return; // ⭐ Hotel Card ক্লিক

  panel.classList.remove('act');
});