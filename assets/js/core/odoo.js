let odooCatalog = null;
let savedOdooSettings = null;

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

function setOdooStatus(message, isError = false) {
  const element = $('odooIntegrationStatus');
  if (!element) return;
  element.textContent = message;
  element.style.color = isError ? 'var(--red)' : 'var(--text-2)';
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
    odooCatalog.products,
    'Select service product',
    settings.productId
  );
  setOdooSelectOptions(
    'odooSalesJournalId',
    odooCatalog.journals.filter(journal => journal.type === 'sale'),
    'Select sales journal',
    settings.salesJournalId
  );
}

async function syncAllOdooCustomers() {
  if (!isAdmin()) {
    toast('Only Admin can sync existing customers.', 'error');
    return;
  }
  try {
    STORE.customers = await dbGetAll(STORES.customers);
  } catch (error) {
    console.error('Could not refresh the customer list:', error);
    setOdooStatus(`Could not load Builder customers: ${error.message}`, true);
    toast(`Could not load Builder customers: ${error.message}`, 'error');
    return;
  }
  const customers = Array.isArray(STORE.customers) ? STORE.customers : [];
  if (!customers.length) {
    setOdooStatus('No customers found in this Umrah Builder account.', true);
    toast('No customers found in this account.', 'error');
    return;
  }
  setOdooStatus(`Syncing ${customers.length} existing customers to Odoo…`);
  try {
    const result = await callOdooFunction('syncAllOdooCustomers', { customers });
    setOdooStatus(`Customer sync complete: ${result.synced} synced, ${result.skipped} skipped, ${result.total} total.`);
    toast(`✅ ${result.synced} customers synced to Odoo`);
  } catch (error) {
    console.error('Existing customer sync failed:', error);
    setOdooStatus(`Customer sync failed: ${error.message}`, true);
    toast(`Customer sync failed: ${error.message}`, 'error');
  }
}

async function syncExistingOdooLeadsAndPackages() {
  if (!isAdmin()) {
    toast('Only Admin can sync existing leads and packages.', 'error');
    return;
  }
  try {
    const [leads, packages] = await Promise.all([
      dbGetAll(STORES.followups),
      dbGetAll(STORES.packages)
    ]);
    STORE.followups = leads;
    STORE.packages = packages;
    const records = [
      ...leads.map(record => ({ type: 'lead', id: record.id, label: record.name || 'Lead' })),
      ...packages.map(record => ({ type: 'package', id: record.id, label: record.name || 'Package' }))
    ];
    if (!records.length) {
      setOdooStatus('No existing leads or packages found in this Umrah Builder account.', true);
      toast('No existing leads or packages found.', 'error');
      return;
    }

    let synced = 0;
    const failed = [];
    for (let index = 0; index < records.length; index++) {
      const record = records[index];
      setOdooStatus(`Syncing existing leads and packages: ${index + 1}/${records.length}…`);
      try {
        await callOdooFunction(
          record.type === 'lead' ? 'syncOdooLead' : 'syncOdooPackage',
          { [record.type === 'lead' ? 'leadId' : 'packageId']: String(record.id) }
        );
        synced++;
      } catch (error) {
        failed.push(`${record.type} ${record.label}: ${error.message}`);
        console.error(`Existing Odoo ${record.type} sync failed for ${record.id}:`, error);
      }
    }

    const message = `Existing leads/packages sync complete: ${synced} synced, ${failed.length} failed, ${records.length} total.`;
    setOdooStatus(failed.length ? `${message} First error: ${failed[0]}` : message, failed.length > 0);
    if (failed.length) toast(message, 'error');
    else toast(`✅ ${synced} existing leads/packages synced to Odoo`);
  } catch (error) {
    console.error('Could not load existing leads and packages:', error);
    setOdooStatus(`Could not load existing leads and packages: ${error.message}`, true);
    toast(`Could not load existing leads and packages: ${error.message}`, 'error');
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
      setOdooStatus('Odoo sales mapping is configured. Customer payments stay in Umrah Builder.');
    } else {
      setOdooStatus('Configure the Odoo service product and sales journal to enable sync.');
    }
  } catch (error) {
    setOdooStatus(`Odoo Worker is not ready: ${error.message}`, true);
  }
}

async function testOdooConnection() {
  setOdooStatus('Connecting to Odoo and loading products/sales journals…');
  try {
    const connection = await callOdooFunction('testOdooConnection');
    const catalog = await callOdooFunction('getOdooCatalog');
    odooCatalog = {
      products: catalog.products || [],
      journals: catalog.journals || []
    };
    applySavedOdooSettings();
    setOdooStatus(`Connected to ${connection.version}; loaded ${odooCatalog.products.length} service products and ${odooCatalog.journals.length} sales journals.`);
  } catch (error) {
    console.error('Odoo connection test failed:', error);
    setOdooStatus(`Connection failed: ${error.message}`, true);
    toast(`Odoo connection failed: ${error.message}`, 'error');
  }
}

async function syncAllOdooVendors() {
  if (!isAdmin()) {
    toast('Only Admin can sync existing vendors.', 'error');
    return;
  }
  if (typeof dbGetAll === 'function') {
    try {
      STORE.vendors = await dbGetAll(STORES.vendors);
    } catch (error) {
      console.error('Could not refresh the vendor list:', error);
    }
  }
  const vendors = Array.isArray(STORE.vendors) ? STORE.vendors : [];
  if (!vendors.length) {
    setOdooStatus('No vendors found in this Umrah Builder account.', true);
    toast('No vendors found in this account.', 'error');
    return;
  }
  setOdooStatus('Syncing existing vendors to Odoo…');
  try {
    const result = await callOdooFunction('syncAllOdooVendors', { vendors });
    setOdooStatus(`Vendor sync complete: ${result.synced} synced, ${result.skipped} skipped, ${result.total} total.`);
    toast(`✅ ${result.synced} vendors synced to Odoo`);
  } catch (error) {
    console.error('Existing vendor sync failed:', error);
    setOdooStatus(`Vendor sync failed: ${error.message}`, true);
    toast(`Vendor sync failed: ${error.message}`, 'error');
  }
}

async function saveOdooIntegrationSettings() {
  if (!isAdmin()) {
    toast('Only Admin can configure Odoo integration.', 'error');
    return;
  }
  try {
    await callOdooFunction('saveOdooSettings', {
      productId: $('odooProductId')?.value || '',
      salesJournalId: $('odooSalesJournalId')?.value || ''
    });
    savedOdooSettings = {
      productId: $('odooProductId').value,
      salesJournalId: $('odooSalesJournalId').value,
      connected: true
    };
    const message = 'Sales mapping saved. Customer payments stay in Umrah Builder.';
    setOdooStatus(message);
    toast(`✅ ${message}`);
  } catch (error) {
    console.error('Saving Odoo mappings failed:', error);
    setOdooStatus(`Could not save Odoo mappings: ${error.message}`, true);
    toast(`Could not save Odoo mappings: ${error.message}`, 'error');
  }
}
