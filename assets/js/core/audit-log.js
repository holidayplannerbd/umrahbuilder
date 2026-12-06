function recordAuditEvent(action, entityType, entityId, summary, details = {}) {
  const user = window.firebaseAuth?.currentUser;
  const record = {
    id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    action: String(action || 'updated'),
    entityType: String(entityType || 'record'),
    entityId: String(entityId ?? ''),
    summary: String(summary || 'Record updated').slice(0, 240),
    details: details && typeof details === 'object' ? details : {},
    userId: user?.uid || null,
    actorName: window.__cachedSettings?.userName
      || user?.displayName
      || user?.email?.split('@')[0]
      || 'Team member',
    role: String(window.currentUserRole || 'unknown'),
    createdAt: Date.now()
  };

  return dbSave(STORES.auditLogs, record).catch(error => {
    console.error('Audit log write failed:', error);
    if (typeof toast === 'function') {
      const permissionDenied = error.code === 'permission-denied'
        || /Missing or insufficient permissions/i.test(error.message || '');
      toast(permissionDenied
        ? 'Change saved, but Firestore denied the audit log write. Deploy the latest firestore.rules and verify the user profile role.'
        : 'Change saved, but its audit entry could not be recorded.', 'error');
    }
    return false;
  });
}
