const BUSINESS_BACKUP_COLLECTIONS = {
  makkahHotels: STORES.makkahHotels,
  madinahHotels: STORES.madinahHotels,
  vacationHotels: STORES.vacationHotels,
  flights: STORES.flights,
  transports: STORES.transports,
  visas: STORES.visas,
  ziyarah: STORES.ziyarah,
  services: STORES.services,
  packages: STORES.packages,
  customers: STORES.customers,
  vendors: STORES.vendors,
  payments: STORES.payments,
  followups: STORES.followups,
  dailyLeadEntries: STORES.dailyLeadEntries,
  auditLogs: STORES.auditLogs
};

async function exportBusinessBackup() {
  if (typeof isAdmin !== 'function' || !isAdmin()) {
    toast('Only an admin can export a business backup.', 'error');
    return false;
  }
  if (!confirm('Download a JSON backup containing customer, package, vendor, payment, and CRM data? Store it securely. Login credentials, app settings, images, and uploaded files are excluded.')) {
    return false;
  }

  showLoading('Preparing business backup...');
  try {
    const collections = {};
    for (const [name, storeName] of Object.entries(BUSINESS_BACKUP_COLLECTIONS)) {
      try {
        collections[name] = await dbGetAll(storeName);
      } catch (error) {
        if (error.code === 'permission-denied' || /Missing or insufficient permissions/i.test(error.message || '')) {
          throw new Error(`Firestore denied access to "${name}". Confirm the signed-in account is Admin and the latest Firestore rules are deployed.`);
        }
        throw new Error(`Could not read "${name}" for backup: ${error.message}`);
      }
    }

    const refunds = await dbGetSetting('refunds');
    const accountsResetAt = await dbGetSetting('accountsResetAt');
    const backup = {
      format: 'umrahbuilder-business-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      excluded: ['credentials', 'app settings', 'images', 'uploaded files'],
      collections,
      accounting: {
        refunds: Array.isArray(refunds) ? refunds : [],
        accountsResetAt: accountsResetAt || null
      }
    };

    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `umrah-builder-backup-${today()}.json`;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`Business backup downloaded (${Object.values(collections).reduce((sum, items) => sum + items.length, 0)} records).`);
    return true;
  } catch (error) {
    console.error('Business backup export failed:', error);
    toast('Backup export failed: ' + error.message, 'error');
    return false;
  } finally {
    hideLoading();
  }
}

async function restoreBusinessBackup(event) {
  const input = event?.target;
  const file = input?.files?.[0];
  if (!file) return false;
  if (typeof isAdmin !== 'function' || !isAdmin()) {
    toast('Only an admin can restore a business backup.', 'error');
    input.value = '';
    return false;
  }
  if (file.size > 50 * 1024 * 1024) {
    toast('Backup file is too large (maximum 50 MB).', 'error');
    input.value = '';
    return false;
  }

  showLoading('Validating backup...');
  let savedCount = 0;
  try {
    const backup = JSON.parse(await file.text());
    if (backup?.format !== 'umrahbuilder-business-backup' || backup.version !== 1
      || !backup.collections || typeof backup.collections !== 'object') {
      throw new Error('This is not a supported Umrah Builder backup.');
    }
    if (backup.accounting !== undefined
      && (!backup.accounting || typeof backup.accounting !== 'object' || Array.isArray(backup.accounting))) {
      throw new Error('The accounting section in this backup is invalid.');
    }
    if (backup.accounting?.refunds !== undefined && !Array.isArray(backup.accounting.refunds)) {
      throw new Error('The refunds section in this backup is invalid.');
    }
    if ((backup.accounting?.refunds || []).some(refund =>
      !refund || typeof refund !== 'object' || Array.isArray(refund)
      || refund.id === undefined || refund.id === null
    )) {
      throw new Error('Some backup refund records are invalid or missing IDs.');
    }

    const backupEntries = Object.entries(BUSINESS_BACKUP_COLLECTIONS)
      .map(([name, storeName]) => [name, storeName, backup.collections[name] ?? []]);
    let totalCount = 0;
    for (const [name, , records] of backupEntries) {
      if (!Array.isArray(records)) throw new Error(`Invalid "${name}" collection in backup.`);
      totalCount += records.length;
      if (records.some(record => !record || typeof record !== 'object'
        || Array.isArray(record) || record.id === undefined || record.id === null)) {
        throw new Error(`Some "${name}" records are invalid or missing IDs.`);
      }
      const ids = records.map(record => String(record.id));
      if (new Set(ids).size !== ids.length) {
        throw new Error(`Duplicate record IDs found in "${name}" inside the backup.`);
      }
    }
    if (totalCount > 50000) throw new Error('Backup contains too many records to restore safely.');

    const currentEntries = await Promise.all(backupEntries.map(async ([name, storeName]) => [
      name,
      new Set((await dbGetAll(storeName)).map(record => String(record.id)))
    ]));
    const currentIds = new Map(currentEntries);
    const counts = backupEntries.map(([name, , records]) => {
      const existing = currentIds.get(name);
      return {
        name,
        newCount: records.filter(record => !existing.has(String(record.id))).length,
        skippedCount: records.filter(record => existing.has(String(record.id))).length
      };
    }).filter(row => row.newCount || row.skippedCount);
    const newCount = counts.reduce((sum, row) => sum + row.newCount, 0);
    const skippedCount = counts.reduce((sum, row) => sum + row.skippedCount, 0);
    const currentRefundsRaw = await dbGetSetting('refunds');
    const currentRefunds = Array.isArray(currentRefundsRaw) ? currentRefundsRaw : [];
    const backupRefunds = Array.isArray(backup.accounting?.refunds) ? backup.accounting.refunds : [];
    const refundIds = new Set(currentRefunds.map(refund => String(refund.id)));
    const newRefunds = [];
    backupRefunds.forEach(refund => {
      const id = String(refund.id);
      if (refundIds.has(id)) return;
      refundIds.add(id);
      newRefunds.push(refund);
    });
    const currentResetAt = await dbGetSetting('accountsResetAt');
    const restoreResetAt = !currentResetAt && !!backup.accounting?.accountsResetAt;
    const preview = counts
      .map(row => `${row.name}: ${row.newCount} new, ${row.skippedCount} already present`)
      .join('\n');
    const confirmed = confirm(
      `Restore preview\n\n${preview || 'No collection records found.'}\n\n`
      + `${newCount} records and ${newRefunds.length} refunds will be added; ${skippedCount} record IDs and ${backupRefunds.length - newRefunds.length} refund IDs will be skipped. `
      + `${restoreResetAt ? 'The Accounts reset date will also be restored. ' : ''}`
      + 'Existing records will never be overwritten. Credentials, settings, images and uploaded files are not restored. Continue?'
    );
    if (!confirmed) return false;

    showLoading(`Restoring ${newCount} records...`);
    for (const [, storeName, records] of backupEntries) {
      const current = currentIds.get(storeName);
      const pending = records.filter(record => !current.has(String(record.id)));
      for (let offset = 0; offset < pending.length; offset += 20) {
        const batch = pending.slice(offset, offset + 20);
        await Promise.all(batch.map(record => dbSave(storeName, record).then(() => {
          savedCount++;
        })));
        showLoading(`Restoring ${savedCount} of ${newCount} records...`);
      }
    }

    const mergedRefunds = [...currentRefunds, ...newRefunds];
    if (newRefunds.length) await dbSaveSetting('refunds', mergedRefunds);
    if (restoreResetAt) {
      await dbSaveSetting('accountsResetAt', backup.accounting.accountsResetAt);
    }
    if (typeof recordAuditEvent === 'function') {
      await recordAuditEvent('backup_restored', 'backup', file.name, `Restored ${savedCount} backup records`);
    }

    toast(`Restore complete: ${savedCount} records and ${newRefunds.length} refunds added; ${skippedCount} duplicate records skipped.`);
    window.setTimeout(() => window.location.reload(), 1200);
    return true;
  } catch (error) {
    console.error('Business backup restore failed:', error);
    toast(`Restore stopped after ${savedCount} records: ${error.message}`, 'error');
    return false;
  } finally {
    hideLoading();
    input.value = '';
  }
}
