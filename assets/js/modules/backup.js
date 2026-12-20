const FULL_BACKUP_FORMAT = 'umrahbuilder-full-backup';
const LEGACY_BACKUP_FORMAT = 'umrahbuilder-business-backup';
const FULL_BACKUP_VERSION = 2;
const MAX_BACKUP_FILE_SIZE = 500 * 1024 * 1024;
const MAX_BACKUP_RECORDS = 100000;
const BACKUP_COLLECTIONS = [
  ...new Set([
    ...Object.values(STORES).filter(name => name !== STORES.userProfiles),
    'tasks'
  ])
];
const BACKUP_EXCLUDED = ['userProfiles', 'settings/gemini_config', 'login credentials', 'browser-local preferences and session data', 'application source code'];

function assertBackupAdmin() {
  if (typeof isAdmin !== 'function' || !isAdmin()) {
    throw new Error('Only an admin can create or restore a full backup.');
  }
}

function serializeBackupValue(value) {
  if (value instanceof Date) {
    return { __umrahBuilderType: 'date', value: value.toISOString() };
  }
  if (value && typeof value.toMillis === 'function' && typeof value.toDate === 'function') {
    return {
      __umrahBuilderType: 'timestamp',
      seconds: value.seconds,
      nanoseconds: value.nanoseconds
    };
  }
  if (value && typeof value.toUint8Array === 'function') {
    const bytes = value.toUint8Array();
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    }
    return { __umrahBuilderType: 'bytes', base64: btoa(binary) };
  }
  if (Array.isArray(value)) return value.map(serializeBackupValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, serializeBackupValue(item)])
    );
  }
  return value;
}

function restoreBackupValue(value) {
  if (Array.isArray(value)) return value.map(restoreBackupValue);
  if (!value || typeof value !== 'object') return value;
  if (value.__umrahBuilderType === 'timestamp') {
    const Timestamp = window.firebaseFns?.Timestamp;
    if (!Timestamp) throw new Error('Firebase Timestamp support is unavailable for this backup.');
    return Timestamp.fromMillis(Number(value.seconds) * 1000 + Number(value.nanoseconds || 0) / 1000000);
  }
  if (value.__umrahBuilderType === 'date') return new Date(value.value);
  if (value.__umrahBuilderType === 'bytes') {
    const Bytes = window.firebaseFns?.Bytes;
    if (!Bytes) throw new Error('Firebase Bytes support is unavailable for this backup.');
    const binary = atob(value.base64 || '');
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    return Bytes.fromUint8Array(bytes);
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, restoreBackupValue(item)])
  );
}

async function getBackupCollectionRecords(collectionName) {
  const { collection, getDocs, query, where, orderBy, documentId } = window.firebaseFns;
  const collectionRef = collection(window.firebaseDB, collectionName);
  const snapshot = collectionName === STORES.settings
    ? await getDocs(query(
      collectionRef,
      where(documentId(), '!=', 'gemini_config'),
      orderBy(documentId())
    ))
    : await getDocs(collectionRef);
  return snapshot.docs.map(document => {
    const data = document.data();
    return serializeBackupValue({
      ...data,
      id: data.id === undefined || data.id === null ? document.id : data.id
    });
  });
}

async function collectFullBackupCollections(onProgress) {
  const collections = {};
  for (let index = 0; index < BACKUP_COLLECTIONS.length; index++) {
    const collectionName = BACKUP_COLLECTIONS[index];
    collections[collectionName] = await getBackupCollectionRecords(collectionName);
    if (onProgress) onProgress(collectionName, index + 1, BACKUP_COLLECTIONS.length);
  }
  return collections;
}

function createFullBackup(collections, exportedAt = new Date().toISOString()) {
  return {
    format: FULL_BACKUP_FORMAT,
    version: FULL_BACKUP_VERSION,
    exportedAt,
    excluded: BACKUP_EXCLUDED,
    collections
  };
}

async function prepareBackupFile(backup) {
  const json = JSON.stringify(backup);
  let blob;
  let extension = 'json';
  if (typeof CompressionStream === 'function') {
    const compressedStream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
    blob = await new Response(compressedStream).blob();
    extension = 'json.gz';
  } else {
    blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  }
  return { blob, extension };
}

function downloadPreparedBackup(prepared, prefix) {
  const { blob, extension } = prepared;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${prefix}-${today()}.${extension}`;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { bytes: blob.size, extension };
}

async function downloadBackupFile(backup, prefix) {
  return downloadPreparedBackup(await prepareBackupFile(backup), prefix);
}

async function exportBusinessBackup() {
  try {
    assertBackupAdmin();
    if (!confirm(
      'Download a full app-data backup? It includes business records, settings, tasks, audit history, and uploaded images. '
      + 'It excludes login credentials, staff access profiles, browser-only session data, and app source code. '
      + 'The file may contain sensitive customer and financial information; store it securely.'
    )) return false;

    showLoading('Preparing full backup...');
    const collections = await collectFullBackupCollections((name, current, total) => {
      showLoading(`Preparing full backup: ${name} (${current}/${total})...`);
    });
    const backup = createFullBackup(collections);
    const { bytes, extension } = await downloadBackupFile(backup, 'umrah-builder-full-backup');
    const recordCount = Object.values(collections).reduce((sum, records) => sum + records.length, 0);
    toast(`Full backup downloaded (${recordCount} records, ${(bytes / (1024 * 1024)).toFixed(1)} MB, ${extension}).`);
    return true;
  } catch (error) {
    console.error('Full backup export failed:', error);
    toast('Backup export failed: ' + error.message, 'error');
    return false;
  } finally {
    hideLoading();
  }
}

async function readBackupFile(file) {
  const header = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const isGzip = header[0] === 0x1f && header[1] === 0x8b;
  if (!isGzip) return JSON.parse(await file.text());
  if (typeof DecompressionStream !== 'function') {
    throw new Error('This browser cannot open compressed backups. Use a current version of Chrome or Edge.');
  }
  const decompressed = file.stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(decompressed).text());
}

function upgradeLegacyBackup(backup) {
  const collections = { ...backup.collections };
  const settings = Array.isArray(collections.settings) ? collections.settings.slice() : [];
  const addLegacySetting = (key, value) => {
    if (value === undefined || value === null || settings.some(item => String(item.id) === key)) return;
    settings.push({ id: key, key, value, savedAt: Date.now() });
  };
  addLegacySetting('refunds', backup.accounting?.refunds);
  addLegacySetting('accountsResetAt', backup.accounting?.accountsResetAt);
  if (settings.length) collections.settings = settings;
  return {
    format: FULL_BACKUP_FORMAT,
    version: 1,
    exportedAt: backup.exportedAt || null,
    collections
  };
}

function validateBackup(backup) {
  const isFullBackup = backup?.format === FULL_BACKUP_FORMAT && backup.version === FULL_BACKUP_VERSION;
  const isLegacyBackup = backup?.format === LEGACY_BACKUP_FORMAT && backup.version === 1;
  if ((!isFullBackup && !isLegacyBackup)
    || !backup.collections || typeof backup.collections !== 'object' || Array.isArray(backup.collections)) {
    throw new Error('This is not a supported Package Builder backup.');
  }
  if (isLegacyBackup && backup.accounting !== undefined
    && (!backup.accounting || typeof backup.accounting !== 'object' || Array.isArray(backup.accounting))) {
    throw new Error('The accounting section in this backup is invalid.');
  }
  if (isLegacyBackup && backup.accounting?.refunds !== undefined && !Array.isArray(backup.accounting.refunds)) {
    throw new Error('The refunds section in this backup is invalid.');
  }
  if (isLegacyBackup && (backup.accounting?.refunds || []).some(refund =>
    !refund || typeof refund !== 'object' || Array.isArray(refund)
    || refund.id === undefined || refund.id === null
  )) {
    throw new Error('Some backup refund records are invalid or missing IDs.');
  }

  const normalized = isLegacyBackup ? upgradeLegacyBackup(backup) : backup;
  const collectionNames = Object.keys(normalized.collections);
  if (collectionNames.some(name => !BACKUP_COLLECTIONS.includes(name))) {
    throw new Error('This backup contains an unsupported or protected collection.');
  }
  if (isFullBackup && BACKUP_COLLECTIONS.some(name => !Object.prototype.hasOwnProperty.call(normalized.collections, name))) {
    throw new Error('This full backup is incomplete; one or more app collections are missing.');
  }

  let totalCount = 0;
  for (const [name, records] of Object.entries(normalized.collections)) {
    if (!Array.isArray(records)) throw new Error(`Invalid "${name}" collection in backup.`);
    totalCount += records.length;
    if (records.some(record => !record || typeof record !== 'object' || Array.isArray(record)
      || record.id === undefined || record.id === null)) {
      throw new Error(`Some "${name}" records are invalid or missing IDs.`);
    }
    const ids = records.map(record => String(record.id));
    if (new Set(ids).size !== ids.length) {
      throw new Error(`Duplicate record IDs found in "${name}" inside the backup.`);
    }
    if (name === STORES.settings && records.some(record => String(record.id) === 'gemini_config')) {
      throw new Error('This backup contains a protected AI configuration record and cannot be restored.');
    }
  }
  if (totalCount > MAX_BACKUP_RECORDS) {
    throw new Error(`Backup contains too many records (${totalCount}); the current safe limit is ${MAX_BACKUP_RECORDS}.`);
  }
  return { backup: normalized, isFullBackup, totalCount };
}

function createRestoreChoiceModal(counts, fileName, isFullBackup) {
  return new Promise(resolve => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-bg act';
    backdrop.id = 'backupRestoreChoiceModal';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');

    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.style.maxWidth = '760px';
    const head = document.createElement('div');
    head.className = 'modal-head';
    const title = document.createElement('h2');
    title.textContent = 'Restore backup preview';
    const close = document.createElement('button');
    close.className = 'close-btn';
    close.type = 'button';
    close.textContent = '×';
    head.append(title, close);

    const body = document.createElement('div');
    body.className = 'modal-body';
    const filename = document.createElement('p');
    filename.textContent = `File: ${fileName}`;
    const explanation = document.createElement('p');
    explanation.textContent = isFullBackup
      ? 'Merge adds records whose IDs are missing and leaves existing records unchanged. Replace replaces app data with this backup; immutable audit history is preserved.'
      : 'This is an older business-only backup. It can be merged, but cannot safely replace a full site because it does not contain settings, images, or all app data.';
    const list = document.createElement('div');
    list.style.cssText = 'max-height:35vh;overflow:auto;border:1px solid #e5e7eb;border-radius:8px;padding:8px 12px;';
    counts.forEach(row => {
      const item = document.createElement('div');
      item.style.cssText = 'display:flex;justify-content:space-between;gap:12px;padding:5px 0;border-bottom:1px solid #f1f1f1;';
      const label = document.createElement('span');
      label.textContent = row.name;
      const value = document.createElement('strong');
      value.textContent = `${row.backupCount} in backup · ${row.currentCount} currently · ${row.newCount} new`;
      value.style.fontSize = '12px';
      value.style.textAlign = 'right';
      item.append(label, value);
      list.appendChild(item);
    });
    const warning = document.createElement('p');
    warning.style.cssText = 'color:#b45309;font-weight:600;';
    warning.textContent = isFullBackup
      ? 'Replace first downloads a safety copy of current data. Do not close this page until restore finishes.'
      : 'Credentials, staff profiles, and app source code are never restored.';
    body.append(filename, explanation, list, warning);

    const footer = document.createElement('div');
    footer.className = 'modal-foot';
    const actions = document.createElement('div');
    actions.className = 'right-actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn btn-secondary';
    cancel.textContent = 'Cancel';
    const merge = document.createElement('button');
    merge.type = 'button';
    merge.className = 'btn btn-primary';
    merge.textContent = 'Merge';
    const replace = document.createElement('button');
    replace.type = 'button';
    replace.className = 'btn btn-danger';
    replace.textContent = 'Replace all app data';
    replace.disabled = !isFullBackup;
    actions.append(cancel, merge, replace);
    footer.appendChild(actions);
    modal.append(head, body, footer);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    let settled = false;
    const finish = mode => {
      if (settled) return;
      settled = true;
      backdrop.remove();
      resolve(mode);
    };
    close.addEventListener('click', () => finish(null));
    cancel.addEventListener('click', () => finish(null));
    merge.addEventListener('click', () => finish('merge'));
    replace.addEventListener('click', () => finish('replace'));
    backdrop.addEventListener('click', event => {
      if (event.target === backdrop) finish(null);
    });
  });
}

async function restoreBusinessBackup(event) {
  const input = event?.target;
  const file = input?.files?.[0];
  if (!file) return false;

  let deletedCount = 0;
  let savedCount = 0;
  try {
    assertBackupAdmin();
    if (file.size > MAX_BACKUP_FILE_SIZE) {
      throw new Error(`Backup file is too large; maximum supported size is ${MAX_BACKUP_FILE_SIZE / (1024 * 1024)} MB.`);
    }

    showLoading('Validating backup...');
    const { backup, isFullBackup, totalCount } = validateBackup(await readBackupFile(file));
    const backupEntries = Object.entries(backup.collections);
    const currentEntries = await Promise.all(backupEntries.map(async ([name]) => [
      name,
      await getBackupCollectionRecords(name)
    ]));
    const currentByName = new Map(currentEntries);
    const counts = backupEntries.map(([name, records]) => {
      const current = currentByName.get(name) || [];
      const currentIds = new Set(current.map(record => String(record.id)));
      return {
        name,
        backupCount: records.length,
        currentCount: current.length,
        newCount: records.filter(record => !currentIds.has(String(record.id))).length
      };
    });
    const safetyBackup = isFullBackup
      ? createFullBackup(Object.fromEntries(BACKUP_COLLECTIONS.map(name => [name, currentByName.get(name) || []])))
      : null;
    const preparedSafetyBackup = safetyBackup ? await prepareBackupFile(safetyBackup) : null;
    hideLoading();

    const mode = await createRestoreChoiceModal(counts, file.name, isFullBackup);
    if (!mode) return false;
    const existingIds = new Map(
      [...currentByName].map(([name, records]) => [name, new Set(records.map(record => String(record.id)))])
    );
    const recordsToRestore = name => {
      const records = backup.collections[name] || [];
      if (mode === 'replace') return records;
      const existing = existingIds.get(name) || new Set();
      return records.filter(record => !existing.has(String(record.id)));
    };
    const currentUid = window.firebaseAuth?.currentUser?.uid || '';
    const incompatiblePackages = recordsToRestore(STORES.packages).filter(record =>
      record.userId !== currentUid || record.salesOwnerId !== currentUid
    );
    const incompatibleDailyEntries = recordsToRestore(STORES.dailyLeadEntries).filter(record =>
      record.employeeId !== currentUid || record.createdBy !== currentUid
    );
    if (incompatiblePackages.length || incompatibleDailyEntries.length) {
      throw new Error(
        'This backup contains package or Daily Entry records attributed to other accounts. '
        + 'No data was changed because attribution is locked. A trusted admin restore process is required for these records.'
      );
    }
    if (mode === 'replace') {
      downloadPreparedBackup(preparedSafetyBackup, 'umrah-builder-pre-restore-safety');
      if (!confirm(
        'The current full backup download has started. Confirm you can keep that safety file. '
        + 'Replace will delete current records in the backed-up collections before restoring the selected file. Continue?'
      )) return false;
    }

    const replaceableEntries = backupEntries.filter(([name]) => name !== 'auditLogs');
    const deleteCount = mode === 'replace'
      ? replaceableEntries.reduce((sum, [name]) => sum + (currentByName.get(name) || []).length, 0)
      : 0;
    showLoading(mode === 'replace'
      ? `Replacing app data (${deleteCount} current records)...`
      : `Merging ${totalCount} backup records...`);

    if (mode === 'replace') {
      for (const [name] of replaceableEntries) {
        const current = currentByName.get(name) || [];
        for (let offset = 0; offset < current.length; offset += 20) {
          await Promise.all(current.slice(offset, offset + 20).map(record => dbDelete(name, record.id)));
          deletedCount += Math.min(20, current.length - offset);
          showLoading(`Removing current data: ${deletedCount}/${deleteCount}...`);
        }
        existingIds.set(name, new Set());
      }
    }

    const totalToSave = backupEntries.reduce((sum, [name, records]) => {
      const existing = existingIds.get(name) || new Set();
      return sum + records.filter(record => !existing.has(String(record.id))).length;
    }, 0);
    const skippedCount = totalCount - totalToSave;
    for (const [name, records] of backupEntries) {
      const existing = existingIds.get(name) || new Set();
      const pending = records.filter(record => !existing.has(String(record.id)));
      for (let offset = 0; offset < pending.length; offset += 20) {
        const batch = pending.slice(offset, offset + 20);
        await Promise.all(batch.map(record => dbSave(name, restoreBackupValue(record)).then(() => {
          savedCount++;
        })));
        showLoading(`Restoring ${savedCount}/${totalToSave} records...`);
      }
    }

    let auditWarning = '';
    if (typeof recordAuditEvent === 'function') {
      try {
        const auditResult = await recordAuditEvent(
          'backup_restored',
          'backup',
          file.name,
          `${mode === 'replace' ? 'Replaced' : 'Merged'} ${savedCount} records; removed ${deletedCount}`
        );
        if (auditResult === false) {
          auditWarning = ' The backup was restored, but the audit event could not be saved.';
        }
      } catch (error) {
        console.error('Backup restore audit event failed:', error);
        auditWarning = ' The backup was restored, but the audit event could not be saved.';
      }
    }

    toast(
      `Restore complete (${mode}): ${savedCount} records restored, ${skippedCount} duplicates skipped, ${deletedCount} removed.${auditWarning}`,
      auditWarning ? 'error' : 'success'
    );
    window.setTimeout(() => window.location.reload(), 1500);
    return true;
  } catch (error) {
    console.error('Full backup restore failed:', error);
    toast(`Restore stopped after ${savedCount} records were restored and ${deletedCount} removed: ${error.message}`, 'error');
    return false;
  } finally {
    hideLoading();
    if (input) input.value = '';
  }
}
