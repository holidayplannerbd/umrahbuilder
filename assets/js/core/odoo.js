let odooCatalog = null;
let savedOdooSettings = null;
let odooSyncInProgress = false;
const ODOO_PAYMENT_METHODS = [
  ['Cash', 'odooPayJournalCash'],
  ['Bank Transfer', 'odooPayJournalBankTransfer'],
  ['bKash', 'odooPayJournalBkash'],
  ['Nagad', 'odooPayJournalNagad'],
  ['Rocket', 'odooPayJournalRocket'],
  ['Cheque', 'odooPayJournalCheque'],
  ['Other', 'odooPayJournalOther']
];

async function callOdooFunction(name, data = {}) {
  const workerUrl = String(window.ODOO_WORKER_URL || '').replace(/\/+$/, '');
  if (!workerUrl) throw new Error('Cloudflare Odoo Worker URL is not configured.');
  const user = window.firebaseAuth?.currentUser;
  if (!user) throw new Error('Please sign in before syncing with Odoo.');
  const token = await user.getIdToken();
  const response = await fetch(`${workerUrl}/${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(data)
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`Odoo Worker returned an unreadable response (${response.status}).`);
  }
  if (!response.ok) {
    throw new Error(payload?.error?.message || `Odoo Worker request failed (${response.status}).`);
  }
  return payload.data;
}

async function syncOdooAfterSave(functionName, data, recordLabel) {
  try {
    const result = await callOdooFunction(functionName, data);
    if (result?.skipped) {
      toast(`${recordLabel} saved in Umrah Builder, but not synced to Odoo: ${result.reason}`, 'warning');
      return null;
    }
    if (result?.warning) {
      toast(`✅ ${recordLabel} synced to Odoo. ${result.warning}`, 'warning');
      return result;
    }
    toast(`✅ ${recordLabel} synced to Odoo`, 'success');
    return result;
  } catch (error) {
    console.error(`${recordLabel} Odoo sync failed:`, error);
    toast(`Saved in Umrah Builder, but Odoo sync failed: ${error.message}`, 'error');
    return null;
  }
}

async function isOdooRecordLinked(kind, id, label) {
  try {
    const result = await callOdooFunction('getOdooLinkStatus', {
      kind,
      id: String(id)
    });
    if (!result.linked) return false;
    toast(`${label} is already posted or synced to Odoo. Handle its cancellation or reversal in Odoo first.`, 'error');
    return true;
  } catch (error) {
    console.error(`Could not verify ${label} Odoo link:`, error);
    toast(`Could not verify ${label} Odoo status; it was not deleted: ${error.message}`, 'error');
    return true;
  }
}

function setOdooStatus(message, isError = false, isSuccess = false) {
  const element = $('odooIntegrationStatus');
  if (!element) return;
  const text = $('odooIntegrationStatusText') || element;
  const icon = $('odooIntegrationStatusIcon');
  text.textContent = message;
  element.classList.toggle('is-error', isError);
  element.classList.toggle('is-success', isSuccess && !isError);
  if (icon) icon.textContent = isError ? '!' : isSuccess ? '✓' : 'i';
}

function setOdooSyncProgress({
  visible = true,
  state = 'running',
  title = 'Syncing records to Odoo',
  detail = '',
  currentLabel = '',
  current = 0,
  total = 0,
  synced = 0,
  skipped = 0,
  failed = 0
} = {}) {
  const panel = $('odooSyncProgress');
  if (!panel) return;

  panel.hidden = !visible;
  ['is-preparing', 'is-running', 'is-complete', 'is-warning', 'is-error']
    .forEach(className => panel.classList.remove(className));
  if (state === 'preparing' || state === 'running' || state === 'complete' || state === 'warning' || state === 'error') {
    panel.classList.add(`is-${state}`);
  }

  const percent = total ? Math.min(100, Math.round((current / total) * 100)) : 0;
  const fill = $('odooProgressFill');
  const track = $('odooProgressTrack');
  const setText = (id, value) => {
    const element = $(id);
    if (element) element.textContent = String(value);
  };
  if (fill) fill.style.width = `${percent}%`;
  if (track) track.setAttribute('aria-valuenow', String(percent));
  setText('odooProgressTitle', title);
  setText('odooProgressPercent', `${percent}%`);
  setText('odooProgressDetail', detail || (total ? `${current} of ${total} records processed` : 'Preparing Builder records…'));
  setText('odooProgressCurrent', currentLabel || (state === 'complete' ? 'Sync complete' : 'Preparing records…'));
  setText('odooProgressSynced', synced);
  setText('odooProgressSkipped', skipped);
  setText('odooProgressFailed', failed);
}

function setOdooSelectOptions(elementId, values, placeholder, selectedValue = '') {
  const select = $(elementId);
  if (!select) return;
  select.innerHTML = `<option value="">${esc(placeholder)}</option>` + values.map(value => {
    const suffix = value.code ? ` (${value.code})` : '';
    return `<option value="${Number(value.id)}">${esc(value.name + suffix)}</option>`;
  }).join('');
  if (selectedValue) select.value = String(selectedValue);
}

function applySavedOdooSettings() {
  if (!odooCatalog) return;
  const settings = savedOdooSettings || {};
  setOdooSelectOptions(
    'odooProductId',
    odooCatalog.products.filter(product => product.sale_ok),
    'Select service product',
    settings.productId
  );
  setOdooSelectOptions(
    'odooExpenseProductId',
    odooCatalog.products.filter(product => product.purchase_ok),
    'Select purchase expense product',
    settings.expenseProductId
  );
  setOdooSelectOptions(
    'odooSalesJournalId',
    odooCatalog.journals.filter(journal => journal.type === 'sale'),
    'Select sales journal',
    settings.salesJournalId
  );
  setOdooSelectOptions(
    'odooPurchaseJournalId',
    odooCatalog.journals.filter(journal => journal.type === 'purchase'),
    'Select Purchase journal',
    settings.purchaseJournalId
  );
  ODOO_PAYMENT_METHODS.forEach(([method, elementId]) => {
    setOdooSelectOptions(
      elementId,
      odooCatalog.journals.filter(journal => ['bank', 'cash'].includes(journal.type)),
      'Select Cash/Bank journal',
      settings.paymentJournals?.[method]
    );
  });
}

async function syncAllOdooData() {
  if (odooSyncInProgress) {
    toast('An Odoo sync is already running. Wait for its report before starting another.', 'warning');
    return;
  }
  if (!isAdmin()) {
    toast('Only Admin can sync all accounting data to Odoo.', 'error');
    return;
  }
  if (!savedOdooSettings?.connected) {
    toast('Connect to Odoo and save the Sales, Purchase, and expense mappings first.', 'error');
    return;
  }
  if (!window.confirm(
    'This will create or update Builder contacts, CRM leads, invoices, vendor bills, payments, and refunds in Odoo. Posted accounting entries will not be overwritten. Continue?'
  )) return;

  odooSyncInProgress = true;
  setOdooSyncProgress({
    state: 'preparing',
    title: 'Preparing your sync',
    detail: 'Loading your Builder records…',
    currentLabel: 'Getting everything ready'
  });
  try {
    const [customers, vendors, leads, packages, documents, refunds] = await Promise.all([
      dbGetAll(STORES.customers),
      dbGetAll(STORES.vendors),
      dbGetAll(STORES.followups),
      dbGetAll(STORES.packages),
      dbGetSetting('documents'),
      dbGetSetting('refunds')
    ]);
    STORE.customers = customers;
    STORE.vendors = vendors;
    STORE.followups = leads;
    STORE.packages = packages;
    const invoices = Array.isArray(documents) ? documents.filter(record => record.invoiceData) : [];
    const refundRecords = Array.isArray(refunds) ? refunds : [];
    const tasks = [];
    customers.forEach(record => tasks.push({
      label: `Customer ${record.customerName || record.id}`,
      name: 'syncOdooContact',
      data: { customerId: String(record.id) }
    }));
    vendors.forEach(record => tasks.push({
      label: `Vendor ${record.name || record.id}`,
      name: 'syncOdooVendor',
      data: { vendorId: String(record.id) }
    }));
    leads.forEach(record => tasks.push({
      label: `Lead ${record.name || record.id}`,
      name: 'syncOdooLead',
      data: { leadId: String(record.id) }
    }));
    packages.forEach(record => tasks.push({
      label: `Package ${record.refNo || record.name || record.id}`,
      name: 'syncOdooPackage',
      data: { packageId: String(record.id) }
    }));
    invoices.forEach(record => tasks.push({
      label: `Invoice ${record.invoiceData.invoiceNo || record.id}`,
      name: 'syncOdooInvoice',
      data: { invoiceId: String(record.id) }
    }));
    packages.forEach(record => tasks.push({
      label: `Vendor bills for ${record.refNo || record.name || record.id}`,
      name: 'syncOdooPackageVendorBills',
      data: { packageId: String(record.id) }
    }));
    customers.forEach(customer => (customer.payments || []).forEach(payment => tasks.push({
      label: `Customer payment ${payment.id}`,
      name: 'syncOdooPayment',
      data: { customerId: String(customer.id), paymentId: String(payment.id) }
    })));
    const packagesWithRecordedPayments = new Set(
      customers.flatMap(customer => customer.payments || [])
        .map(payment => String(payment.packageId || ''))
        .filter(Boolean)
    );
    packages
      .filter(record => Number(record.advanceAmount || 0) > 0
        && !packagesWithRecordedPayments.has(String(record.id)))
      .forEach(record => tasks.push({
        label: `Advance for ${record.refNo || record.name || record.id}`,
        name: 'syncOdooPackageAdvance',
        data: { packageId: String(record.id) }
      }));
    vendors.forEach(vendor => (vendor.payments || []).forEach(payment => tasks.push({
      label: `Vendor payment ${payment.id}`,
      name: 'syncOdooVendorPayment',
      data: { vendorId: String(vendor.id), paymentId: String(payment.id) }
    })));
    refundRecords.forEach(refund => tasks.push({
      label: `Refund ${refund.id}`,
      name: 'syncOdooRefund',
      data: { refundId: String(refund.id) }
    }));

    if (!tasks.length) {
      setOdooStatus('No Builder records were found to sync.', true);
      setOdooSyncProgress({
        state: 'complete',
        title: 'Nothing to sync',
        detail: 'No Builder records were found for this sync.',
        currentLabel: 'No records found'
      });
      toast('No Builder records were found to sync.', 'warning');
      return;
    }

    const resultCounts = { synced: 0, skipped: 0 };
    const issues = [];
    const recordResult = (result, label) => {
      if (Array.isArray(result?.results)) {
        result.results.forEach(item => recordResult(item, `${label} · ${item.vendorId || item.label || 'record'}`));
      } else if (result?.error) {
        issues.push(`${label}: ${result.error}`);
      } else if (result?.skipped) {
        resultCounts.skipped++;
        issues.push(`${label}: ${result.reason || 'Skipped by Odoo.'}`);
      } else {
        resultCounts.synced++;
      }
    };

    for (let index = 0; index < tasks.length; index++) {
      const task = tasks[index];
      setOdooStatus(`Syncing Odoo records ${index + 1}/${tasks.length}: ${task.label}…`);
      setOdooSyncProgress({
        state: 'running',
        title: 'Syncing records to Odoo',
        detail: `Record ${index + 1} of ${tasks.length}`,
        currentLabel: task.label,
        current: index,
        total: tasks.length,
        synced: resultCounts.synced,
        skipped: resultCounts.skipped,
        failed: issues.length - resultCounts.skipped
      });
      try {
        const result = await callOdooFunction(task.name, task.data);
        recordResult(result, task.label);
      } catch (error) {
        issues.push(`${task.label}: ${error.message}`);
        console.error(`Odoo sync failed for ${task.label}:`, error);
      }
      setOdooSyncProgress({
        state: 'running',
        title: 'Syncing records to Odoo',
        detail: `Processed ${index + 1} of ${tasks.length} records`,
        currentLabel: task.label,
        current: index + 1,
        total: tasks.length,
        synced: resultCounts.synced,
        skipped: resultCounts.skipped,
        failed: issues.length - resultCounts.skipped
      });
    }

    const failed = issues.length - resultCounts.skipped;
    const summary = `Odoo sync finished: ${resultCounts.synced} synced, ${resultCounts.skipped} skipped, ${failed} failed (${tasks.length} operations).`;
    const details = issues.length ? ` First issues: ${issues.slice(0, 3).join(' | ')}` : '';
    setOdooSyncProgress({
      state: failed ? 'error' : resultCounts.skipped ? 'warning' : 'complete',
      title: failed ? 'Sync finished with errors' : resultCounts.skipped ? 'Sync finished with skipped items' : 'Sync complete',
      detail: summary,
      currentLabel: issues.length ? issues.slice(0, 3).join(' · ') : 'All processed records were sent successfully.',
      current: tasks.length,
      total: tasks.length,
      synced: resultCounts.synced,
      skipped: resultCounts.skipped,
      failed
    });
    setOdooStatus(`${summary}${details}`, failed > 0, failed === 0);
    toast(`${summary}${details}`, failed ? 'error' : resultCounts.skipped ? 'warning' : 'success');
  } catch (error) {
    console.error('Could not load Builder data for Odoo sync:', error);
    setOdooSyncProgress({
      state: 'error',
      title: 'Could not prepare the sync',
      detail: error.message,
      currentLabel: 'Please check the error and try again.'
    });
    setOdooStatus(`Could not load Builder data for Odoo sync: ${error.message}`, true);
    toast(`Could not load Builder data for Odoo sync: ${error.message}`, 'error');
  } finally {
    odooSyncInProgress = false;
  }
}

async function loadOdooIntegrationSettings() {
  const section = $('odooIntegrationSection');
  if (!isAdmin()) {
    if (section) section.style.display = 'none';
    return;
  }
  try {
    savedOdooSettings = await callOdooFunction('getOdooSettings');
    if (odooCatalog) applySavedOdooSettings();
    if (savedOdooSettings.connected) {
      const unmapped = ODOO_PAYMENT_METHODS
        .map(([method]) => method)
        .filter(method => !savedOdooSettings.paymentJournals?.[method]);
      setOdooStatus(unmapped.length
        ? `Odoo sales/purchase mappings are configured. Map payment journals for: ${unmapped.join(', ')}.`
        : 'Odoo accounting mappings are configured. Use Sync all to send Builder changes.');
    } else {
      setOdooStatus('Configure the Odoo sales product/journal and purchase expense product/journal before syncing.');
    }
  } catch (error) {
    setOdooStatus(`Odoo Worker is not ready: ${error.message}`, true);
  }
}

async function testOdooConnection() {
  setOdooStatus('Connecting to Odoo and loading accounting options…');
  try {
    const connection = await callOdooFunction('testOdooConnection');
    const catalog = await callOdooFunction('getOdooCatalog');
    odooCatalog = {
      products: catalog.products || [],
      journals: catalog.journals || []
    };
    applySavedOdooSettings();
    const salesProducts = odooCatalog.products.filter(product => product.sale_ok).length;
    const purchaseProducts = odooCatalog.products.filter(product => product.purchase_ok).length;
    const accountingJournals = odooCatalog.journals.filter(journal =>
      ['sale', 'purchase', 'cash', 'bank'].includes(journal.type)
    ).length;
    setOdooStatus(`Connected to ${connection.version}; loaded ${salesProducts} sales products, ${purchaseProducts} purchase products, and ${accountingJournals} accounting journals.`);
  } catch (error) {
    console.error('Odoo connection test failed:', error);
    setOdooStatus(`Connection failed: ${error.message}`, true);
    toast(`Odoo connection failed: ${error.message}`, 'error');
  }
}

async function saveOdooIntegrationSettings() {
  if (!isAdmin()) {
    toast('Only Admin can configure Odoo integration.', 'error');
    return;
  }
  try {
    const paymentJournals = {};
    ODOO_PAYMENT_METHODS.forEach(([method, elementId]) => {
      paymentJournals[method] = $(elementId)?.value || '';
    });
    const settings = {
      productId: $('odooProductId')?.value || '',
      salesJournalId: $('odooSalesJournalId')?.value || '',
      expenseProductId: $('odooExpenseProductId')?.value || '',
      purchaseJournalId: $('odooPurchaseJournalId')?.value || '',
      paymentJournals
    };
    await callOdooFunction('saveOdooSettings', settings);
    savedOdooSettings = { ...settings, connected: true };
    const message = 'Full accounting mappings saved. Use Sync all to post current Builder records to Odoo.';
    setOdooStatus(message);
    toast(`✅ ${message}`);
  } catch (error) {
    console.error('Saving Odoo mappings failed:', error);
    setOdooStatus(`Could not save Odoo mappings: ${error.message}`, true);
    toast(`Could not save Odoo mappings: ${error.message}`, 'error');
  }
}
