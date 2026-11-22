/* ============================================================
   UMRAH BUILDER — PAGES / BUSINESS / PERFORMANCE
   Top performer ranking is based on CRM activity and lead outcomes.
   ============================================================ */

const PERF_WEIGHTS = {
  uniqueLeadsWorked: 20,
  activityPoints: 25,
  qualifiedLeads: 15,
  quotations: 15,
  wonLeads: 20,
  reportedLeads: 5
};
let performanceTasks = [];

async function loadPerformanceTasks() {
  const { collection, getDocs } = window.firebaseFns;
  const snapshot = await getDocs(collection(window.firebaseDB, 'tasks'));
  performanceTasks = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
}

/* ==================== GET NAME BY UID ==================== */
function getPerformanceUserName(uid) {
  if (!uid) return 'Unknown';

  const profiles = window.__userProfiles || {};
  if (profiles[uid]?.name) return profiles[uid].name;
  const member = typeof TEAM_MEMBERS !== 'undefined' && TEAM_MEMBERS.find(m => String(m.id) === String(uid));
  if (member?.name) return member.name;

  const cu = window.firebaseAuth?.currentUser;
  if (cu && cu.uid === uid) {
    return cu.displayName || cu.email?.split('@')[0] || 'You';
  }

  return 'Team Member';
}

/* ==================== GET PHOTO BY UID ==================== */
function getPerformanceUserPhoto(uid) {
  if (!uid) return '';

  const profiles = window.__userProfiles || {};
  if (profiles[uid]?.photo) return profiles[uid].photo;
  const member = typeof TEAM_MEMBERS !== 'undefined' && TEAM_MEMBERS.find(m => String(m.id) === String(uid));
  if (member?.photo) return member.photo;

  const cu = window.firebaseAuth?.currentUser;
  if (cu && cu.uid === uid) {
    return cu.photoURL || '';
  }

  return '';
}

function formatPerformanceDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'Not tracked';
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function resolvePerformanceUserId(value, statsMap) {
  if (!value || typeof value !== 'string') return '';
  if (statsMap[value]) return value;
  const profiles = window.__userProfiles || {};
  const identity = value.trim().toLowerCase();

  const profile = Object.values(profiles).find(p =>
    [p.uid, p.email, p.name, p.username]
      .some(candidate => String(candidate || '').trim().toLowerCase() === identity)
  );
  if (profile?.uid) return profile.uid;
  const member = typeof TEAM_MEMBERS !== 'undefined' && TEAM_MEMBERS.find(m =>
    [m.id, m.email, m.name]
      .some(candidate => String(candidate || '').trim().toLowerCase() === identity)
  );
  return member?.id || '';
}

function resolvePerformanceActor(record, statsMap) {
  return resolvePerformanceUserId(String(record.by || ''), statsMap)
    || resolvePerformanceUserId(String(record.byName || ''), statsMap);
}

/* ==================== BUILD REAL STATS ==================== */
function buildPerformanceStats(tasks = performanceTasks) {
  const statsMap = {};
  const profiles = window.__userProfiles || {};

  const ensureStats = (uid, role) => {
    if (!uid) return null;
    if (!statsMap[uid]) {
      statsMap[uid] = {
        uid, role: role || profiles[uid]?.role || 'staff',
        packages: 0, confirmed: 0, revenue: 0, customers: new Set(),
        assignedLeads: 0, workedLeadIds: new Set(), qualifiedLeadIds: new Set(),
        quotedLeadIds: new Set(), wonLeadIds: new Set(), lostLeadIds: new Set(),
        activityCount: 0, activityPoints: 0, manualActivities: 0, systemInitiatedActivities: 0,
        callsAttempted: 0, callsConnected: 0, whatsappConversations: 0, whatsappInitiated: 0,
        overdue: 0,
        dailyLeads: 0, dailySales: 0,
        tasksCompleted: 0, trackedTaskSeconds: 0, trackedTasks: 0,
        averageTaskSeconds: 0
      };
    }
    return statsMap[uid];
  };

  Object.values(profiles).forEach(profile => {
    if (profile.uid) ensureStats(profile.uid, profile.role);
  });
  if (typeof TEAM_MEMBERS !== 'undefined') {
    TEAM_MEMBERS.forEach(member => ensureStats(member.id, member.role));
  }

  STORE.packages.forEach(p => {
    const uid = p.userId;
    if (!uid) return;

    const s = ensureStats(uid);
    s.packages++;
    if (['Confirmed', 'Paid', 'Completed', 'Travelled'].includes(p.status)) {
      s.confirmed++;
      const revenue = Number(p.grandTotal || 0);
      if (Number.isFinite(revenue)) s.revenue += Math.max(0, revenue);
    }
    if (p.customerName) s.customers.add(p.customerName);
  });

  const stagePoints = { qualified: 2, interested: 2, quoted: 2, won: 4, lost: 0.5 };
  const normalizedStage = stage => stage === 'interested' ? 'qualified' : stage;
  const addLeadStage = (uid, leadId, stage) => {
    const s = ensureStats(uid);
    if (!s) return;
    const normalized = normalizedStage(stage);
    const stageSet = normalized === 'qualified' ? s.qualifiedLeadIds
      : normalized === 'quoted' ? s.quotedLeadIds
      : normalized === 'won' ? s.wonLeadIds
      : normalized === 'lost' ? s.lostLeadIds
      : null;
    if (!stageSet || stageSet.has(leadId)) return;
    stageSet.add(leadId);
    s.activityPoints += stagePoints[normalized] || 0;
  };

  (STORE.followups || []).forEach(f => {
    const leadId = String(f.id);
    const ownerId = resolvePerformanceUserId(String(f.assignedTo || ''), statsMap);
    if (ownerId) {
      const ownerStats = ensureStats(ownerId);
      ownerStats.assignedLeads++;
      const deadline = f.nextDate || f.date;
      const status = normalizedStage(f.status || 'new');
      if (!f.completed && !['won', 'lost', 'hold'].includes(status) &&
          deadline && deadline < new Date().toISOString().slice(0, 10)) ownerStats.overdue++;
    }

    (f.activities || []).forEach(activity => {
      const actorId = resolvePerformanceActor(activity, statsMap);
      if (!actorId) return;
      const s = ensureStats(actorId);
      s.workedLeadIds.add(leadId);
      s.activityCount++;
      const systemInitiated = activity.verification === 'system_initiated' || activity.verification === 'system_verified';
      if (systemInitiated) s.systemInitiatedActivities++;
      else s.manualActivities++;

      const type = String(activity.type || 'other').toLowerCase();
      const activityWeights = { call: 1.5, whatsapp: 1.5, meeting: 1.5, email: 1, note: 0.5, other: 0.5 };
      s.activityPoints += systemInitiated ? 0.25 : (activityWeights[type] || 0.5);
      if (type === 'call') {
        s.callsAttempted++;
        if (!systemInitiated && (activity.callOutcome === 'connected' || activity.connected === true)) s.callsConnected++;
      }
      if (type === 'whatsapp') {
        if (systemInitiated) s.whatsappInitiated++;
        else s.whatsappConversations++;
      }
      if (activity.outcome) addLeadStage(actorId, leadId, activity.outcome);
    });

    (f.auditTrail || []).forEach(event => {
      if (event.type !== 'status' || !event.to) return;
      const actorId = resolvePerformanceActor(event, statsMap);
      if (!actorId) return;
      const s = ensureStats(actorId);
      s.workedLeadIds.add(leadId);
      s.activityPoints += 1;
      addLeadStage(actorId, leadId, event.to);
    });

    if (ownerId) {
      const status = normalizedStage(f.status || 'new');
      const stageSetName = status === 'qualified' ? 'qualifiedLeadIds'
        : status === 'quoted' ? 'quotedLeadIds'
        : status === 'won' ? 'wonLeadIds'
        : status === 'lost' ? 'lostLeadIds'
        : '';
      const alreadyAttributed = stageSetName && Object.values(statsMap).some(s => s[stageSetName].has(leadId));
      if (stageSetName && !alreadyAttributed) addLeadStage(ownerId, leadId, status);
    }
  });

  (STORE.dailyLeadEntries || []).forEach(entry => {
    if (!entry.employeeId) return;
    const s = ensureStats(resolvePerformanceUserId(String(entry.employeeId), statsMap));
    if (!s) return;
    s.dailyLeads += Number(entry.messenger || 0) + Number(entry.whatsapp || 0);
    s.dailySales += Number(entry.sales || 0);
  });

  tasks.forEach(task => {
    if (!(task.done === true || String(task.status || '').toLowerCase() === 'done')) return;

    let uid = Object.prototype.hasOwnProperty.call(task, 'completedBy')
      ? task.completedBy
      : '';
    if (!Object.prototype.hasOwnProperty.call(task, 'completedBy')) {
      const assignees = Array.isArray(task.assignedTo) ? task.assignedTo : [task.assignedTo];
      if (assignees.length !== 1 || ['both', 'all'].includes(String(assignees[0] || '').toLowerCase())) return;
      uid = resolvePerformanceUserId(String(assignees[0] || ''), statsMap);
    }
    if (!uid) return;

    const s = ensureStats(uid);
    s.tasksCompleted++;
    const seconds = Number(task.totalTime || 0);
    if (Number.isFinite(seconds) && seconds > 0) {
      s.trackedTaskSeconds += seconds;
      s.trackedTasks++;
    }
  });

  const result = [];
  for (const uid of Object.keys(statsMap)) {
    const s = statsMap[uid];
    if (String(s.role || '').toLowerCase() === 'accountant') continue;
    result.push({
      uid,
      role: String(s.role || 'staff').replace(/^./, c => c.toUpperCase()),
      name: getPerformanceUserName(uid),
      photo: getPerformanceUserPhoto(uid),
      packages: s.packages,
      confirmed: s.confirmed,
      revenue: s.revenue,
      customers: s.customers.size,
      assignedLeads: s.assignedLeads,
      leadsHandled: s.workedLeadIds.size,
      activityCount: s.activityCount,
      activityPoints: s.activityPoints,
      manualActivities: s.manualActivities,
      systemInitiatedActivities: s.systemInitiatedActivities,
      callsAttempted: s.callsAttempted,
      callsConnected: s.callsConnected,
      whatsappConversations: s.whatsappConversations,
      whatsappInitiated: s.whatsappInitiated,
      qualified: s.qualifiedLeadIds.size,
      quoted: s.quotedLeadIds.size,
      won: s.wonLeadIds.size,
      lost: s.lostLeadIds.size,
      overdue: s.overdue,
      dailyLeads: s.dailyLeads,
      dailySales: s.dailySales,
      tasksCompleted: s.tasksCompleted,
      trackedTasks: s.trackedTasks,
      averageTaskSeconds: s.trackedTasks ? s.trackedTaskSeconds / s.trackedTasks : 0
    });
  }

  const scoreMetrics = {
    uniqueLeadsWorked: s => s.leadsHandled,
    activityPoints: s => s.activityPoints,
    qualifiedLeads: s => s.qualified,
    quotations: s => s.quoted,
    wonLeads: s => s.won,
    reportedLeads: s => s.dailyLeads
  };
  const maxValues = Object.fromEntries(Object.entries(scoreMetrics).map(([key, getValue]) => [
    key,
    Math.max(0, ...result.map(getValue))
  ]));

  result.forEach(s => {
    s.scoreBreakdown = {};
    s.combinedScore = Object.keys(PERF_WEIGHTS).reduce((score, key) => {
      const metricValue = scoreMetrics[key](s);
      const normalized = maxValues[key] ? metricValue / maxValues[key] * 100 : 0;
      s.scoreBreakdown[key] = normalized * PERF_WEIGHTS[key] / 100;
      return score + s.scoreBreakdown[key];
    }, 0);
  });

  result.sort((a, b) => b.combinedScore - a.combinedScore || a.name.localeCompare(b.name));

  return result;
}

/* ==================== RENDER PERFORMANCE ==================== */
async function renderPerformance() {
  if (typeof refreshUserProfiles === 'function') await refreshUserProfiles();

  try {
    await loadPerformanceTasks();
  } catch (e) {
    toast('Could not load task performance data: ' + e.message, 'error');
    performanceTasks = [];
  }

  const stats = buildPerformanceStats();
  const top = stats[0];

  /* ============ Top Performer Card ============ */
  const topCard = document.getElementById('topPerformerCard');
  if (topCard) {
    if (top && top.combinedScore > 0) {
      const avatarHtml = top.photo
        ? `<img src="${top.photo}" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`
        : `🥇`;

      topCard.innerHTML = `
        <div class="top-performer-card">
          <div class="top-performer-content">
            <div class="top-performer-avatar">${avatarHtml}</div>
            <div class="top-performer-info">
              <div class="top-performer-label">🏆 Top Performer</div>
              <div class="top-performer-name">${esc(top.name)}</div>
              <div class="top-performer-stats">
                <span>📦 <b>${top.packages}</b> packages</span>
                <span>🛒 <b>${top.confirmed}</b> sold · ${fmt(top.revenue)}</span>
                <span>🎯 <b>${top.leadsHandled}</b> unique leads worked · 📝 <b>${top.activityCount}</b> activities</span>
                <span>📞 <b>${top.callsAttempted}</b> calls (${top.callsConnected} connected) · 💬 <b>${top.whatsappConversations}</b> logged WhatsApp · <b>${top.whatsappInitiated}</b> initiated</span>
                <span>🔥 <b>${top.qualified}</b> qualified · 📄 <b>${top.quoted}</b> quotations · 📅 <b>${top.dailyLeads}</b> reported leads</span>
                <span>🧾 <b>${top.manualActivities}</b> manual · ⚙️ <b>${top.systemInitiatedActivities}</b> system initiated</span>
              </div>
              <div class="top-performer-score">
                ⭐ CRM work score: ${top.combinedScore.toFixed(1)} / 100
              </div>
            </div>
            <div class="top-performer-bonus">
              <div class="lbl">🎯 CRM Work Points</div>
              <div class="val">${(top.activityPoints || 0).toFixed(1)}</div>
            </div>
          </div>
        </div>
      `;
    } else {
      topCard.innerHTML = `<div style="padding:20px;background:var(--bg-2);border-radius:14px;text-align:center;color:var(--text-3);font-size:13px">📊 No performance data yet</div>`;
    }
  }

  const ac = document.getElementById('perfActiveCount');
  if (ac) ac.textContent = stats.length + ' Team Members';

  /* ============ Leaderboard Table ============ */
  const ptb = document.getElementById('perfTableBody');
  if (ptb) {
    if (!stats.length) {
      ptb.innerHTML = '<tr><td colspan="19" style="text-align:center;padding:32px;color:var(--text-3)">No team performance data yet</td></tr>';
    } else {
      ptb.innerHTML = stats.map((d, i) => {
        const rc = i === 0 ? 'r1' : i === 1 ? 'r2' : i === 2 ? 'r3' : 'rn';
        const scorePct = Math.min(100, d.combinedScore).toFixed(0);
        const isMe = window.firebaseAuth?.currentUser?.uid === d.uid;

        const avatarContent = d.photo
          ? `<img src="${d.photo}" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`
          : esc((d.name[0] || 'A').toUpperCase());

        return `<tr ${isMe ? 'style="background:var(--primary-bg)"' : ''}>
          <td><div class="rank-badge ${rc}">${i + 1}</div></td>
          <td><div style="display:flex;align-items:center;gap:10px">
            <div class="customer-avatar" style="width:36px;height:36px;font-size:14px;overflow:hidden">${avatarContent}</div>
            <div>
              <div style="font-weight:700">${esc(d.name)}${isMe ? ' <span style="color:var(--primary);font-size:10px">(You)</span>' : ''}</div>
              <div style="font-size:11px;color:var(--text-3)">${d.customers} customers</div>
            </div>
          </div></td>
          <td><span class="pill ${isMe ? 'confirmed' : 'quoted'}">${esc(d.role)}</span></td>
          <td><b>${d.dailyLeads || 0}</b></td>
          <td>${d.assignedLeads || 0}</td>
          <td>${d.leadsHandled || 0}</td>
          <td>${d.activityCount || 0}<small style="display:block;color:var(--text-3)">${(d.activityPoints || 0).toFixed(1)} work pts</small></td>
          <td>${d.callsAttempted || 0}<small style="display:block;color:var(--text-3)">${d.callsConnected || 0} connected</small></td>
          <td>${d.whatsappConversations || 0}<small style="display:block;color:var(--text-3)">${d.whatsappInitiated || 0} initiated</small></td>
          <td>${d.qualified || 0}</td>
          <td>${d.quoted || 0}</td>
          <td><b style="color:var(--green)">${d.won || 0}</b> / <span style="color:var(--red)">${d.lost || 0}</span></td>
          <td><b style="color:${(d.overdue || 0) ? 'var(--red)' : 'var(--green)'}">${d.overdue || 0}</b></td>
          <td><b>${d.packages}</b></td>
          <td>${d.confirmed}</td>
          <td style="color:var(--green);font-weight:800">${fmt(d.revenue)}</td>
          <td>${d.tasksCompleted}</td>
          <td>${formatPerformanceDuration(d.averageTaskSeconds)}</td>
          <td>
            <div class="perf-bar"><div class="perf-bar-fill" style="width:${scorePct}%"></div></div>
            <div style="font-size:10px;color:var(--text-3);margin-top:2px">
              <b>${d.combinedScore.toFixed(1)}</b> (${scorePct}%)
            </div>
          </td>
        </tr>`;
      }).join('');
    }
  }

  /* ============ Chart: Cumulative Line ============ */
  const canvas = document.getElementById('perfChart');
  if (canvas) {
    if (perfChart) perfChart.destroy();
    
    const days = Array.from({ length: 30 }, (_, i) => i + 1);
    const colors = ['#f97316', '#3b82f6', '#22c55e', '#a855f7', '#ef4444', '#06b6d4', '#ec4899', '#f59e0b', '#10b981', '#8b5cf6'];

    /* ⭐ Show ALL staff (not just 4) */
    const datasets = stats.map((stat, idx) => {
      const color = colors[idx % colors.length];
      
      /* ⭐ Cumulative count over 30 days */
      let cumulative = 0;
      const cumCounts = days.map(d => {
        const start = new Date();
        start.setDate(start.getDate() - (30 - d));
        start.setHours(0, 0, 0, 0);
        const end = new Date(start);
        end.setDate(end.getDate() + 1);
        
        const count = STORE.packages.filter(p => {
          if (p.userId !== stat.uid) return false;
          const c = new Date(p.createdAt || 0);
          return c >= start && c < end;
        }).length;
        
        cumulative += count;
        return cumulative;
      });
      
      /* ⭐ Check if this staff has ANY data in 30 days */
      const totalIn30Days = cumCounts[cumCounts.length - 1] || 0;
      
      return {
        label: stat.name + (totalIn30Days === 0 ? ' (no recent data)' : ` (${totalIn30Days})`),
        data: cumCounts,
        borderColor: color,
        backgroundColor: color + '15',
        borderWidth: totalIn30Days === 0 ? 1 : 2.5,
        borderDash: totalIn30Days === 0 ? [5, 5] : [],
        tension: .35,
        pointRadius: 0,
        pointHoverRadius: 6,
        pointHoverBackgroundColor: color,
        pointHoverBorderColor: '#fff',
        pointHoverBorderWidth: 3,
        fill: false
      };
    });

    if (!datasets.length) {
      datasets.push({ 
        label: 'No data', 
        data: days.map(() => 0), 
        borderColor: '#a1a1aa', 
        borderWidth: 1 
      });
    }

    perfChart = new Chart(canvas, {
      type: 'line',
      data: { labels: days.map(d => d === 1 || d % 5 === 0 ? d : ''), datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false
        },
        plugins: {
          legend: { 
            position: 'top', 
            labels: { 
              boxWidth: 12, 
              padding: 14, 
              font: { size: 11, weight: '600' },
              usePointStyle: true,
              pointStyle: 'circle'
            } 
          },
          tooltip: {
            backgroundColor: 'rgba(24,24,27,.95)',
            padding: 12,
            cornerRadius: 8,
            titleFont: { size: 12, weight: '700' },
            bodyFont: { size: 11 },
            callbacks: {
              label: ctx => `${ctx.dataset.label.split(' (')[0]}: ${ctx.parsed.y} package${ctx.parsed.y !== 1 ? 's' : ''}`
            }
          }
        },
        scales: {
          x: { 
            grid: { display: false }, 
            ticks: { font: { size: 10 }, color: '#a1a1aa' },
            border: { display: false }
          },
          y: { 
            beginAtZero: true, 
            grid: { color: 'rgba(0,0,0,.05)' }, 
            ticks: { precision: 0, font: { size: 10 }, color: '#a1a1aa', padding: 8 },
            border: { display: false },
            title: {
              display: true,
              text: 'Total Packages Created',
              font: { size: 10, weight: '600' },
              color: '#a1a1aa'
            }
          }
        }
      }
    });
  }
}
/* ==================== MANAGE EMPLOYEES ==================== */
async function openManageEmployees() {
  if (typeof refreshUserProfiles === 'function') {
    try { await refreshUserProfiles(); } catch (e) {}
  }
  try {
    await loadPerformanceTasks();
  } catch (e) {
    toast('Could not load task performance data: ' + e.message, 'error');
    return;
  }
  const stats = buildPerformanceStats();
  const lines = stats.map((s, i) =>
    `${i + 1}. ${s.name}\n   📦 ${s.packages} created · 🛒 ${s.confirmed} sold · ✅ ${s.tasksCompleted} tasks · ⏱ ${formatPerformanceDuration(s.averageTaskSeconds)} avg · ⭐ ${s.combinedScore.toFixed(1)}`
  ).join('\n\n');
  alert(`👥 Team Members (${stats.length}):\n\n${lines || 'No users yet'}\n\n📊 Ranking: 20% packages created, 20% sold packages, 20% sales revenue, 25% completed tasks, 15% task speed`);
}

async function showTeamLeaderboard() {
  try {
    await loadPerformanceTasks();
  } catch (e) {
    toast('Could not load task performance data: ' + e.message, 'error');
    return;
  }
  const stats = buildPerformanceStats();
  const lines = stats.map((s, i) =>
    `${i + 1}. ${s.name} — ${s.combinedScore.toFixed(1)} pts (${s.packages} created, ${s.confirmed} sold, ${s.tasksCompleted} tasks, ${formatPerformanceDuration(s.averageTaskSeconds)} avg)`
  );
  alert('🏆 Team Leaderboard:\n\n' + (lines.join('\n') || 'No data yet'));
}