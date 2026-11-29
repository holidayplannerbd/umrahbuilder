const crypto = require('node:crypto');

class OdooError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const ODOO_URL = 'https://holiday-planner.odoo.com';

function requireUid(request) {
  if (!request.auth) throw new OdooError('unauthenticated', 'Please sign in first.');
  return request.auth.uid;
}

async function requireRole(db, request, allowedRoles) {
  const uid = requireUid(request);
  const snapshot = await db.collection('userProfiles').doc(uid).get();
  const role = String(snapshot.data()?.role || '').toLowerCase();
  if (!allowedRoles.includes(role)) {
    throw new OdooError('permission-denied', 'Your account cannot use Odoo integration.');
  }
  return uid;
}

async function readSettings(db) {
  const snapshot = await db.collection('integrationSettings').doc('odoo').get();
  return snapshot.exists ? snapshot.data() : {};
}

function clientFor(settings, apiKey) {
  if (!apiKey) throw new Error('Odoo API key is not configured in Cloudflare Worker secrets.');
  const url = new URL(settings.baseUrl || ODOO_URL);
  if (url.protocol !== 'https:' || url.hostname !== 'holiday-planner.odoo.com') {
    throw new Error('Odoo URL must be https://holiday-planner.odoo.com.');
  }

  return {
    async call(model, method, params = {}) {
      const response = await fetch(
        `${url.origin}/json/2/${encodeURIComponent(model)}/${encodeURIComponent(method)}`,
        {
          method: 'POST',
          headers: {
            Authorization: `bearer ${apiKey}`,
            'Content-Type': 'application/json; charset=utf-8',
            'User-Agent': 'UmrahBuilder/1.0'
          },
          body: JSON.stringify(params),
          signal: AbortSignal.timeout(20000)
        }
      );
      const text = await response.text();
      let payload;
      try {
        payload = text ? JSON.parse(text) : null;
      } catch {
        throw new Error(`Odoo returned an unreadable response (${response.status}).`);
      }
      if (!response.ok) {
        const detail = typeof payload?.message === 'string'
          ? payload.message
          : `Odoo request failed (${response.status}).`;
        throw new Error(detail.slice(0, 500));
      }
      return payload;
    }
  };
}

function idValue(value) {
  return Array.isArray(value) ? Number(value[0]) || null : Number(value) || null;
}

function safeNumber(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error(`${label} must be a valid non-negative amount.`);
  return Math.round((number + Number.EPSILON) * 100) / 100;
}

function hash(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function linkDocId(kind, id) {
  return `${kind}_${String(id).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

async function readLink(db, kind, id) {
  const snapshot = await db.collection('integrationLinks').doc(linkDocId(kind, id)).get();
  return snapshot.exists ? snapshot.data() : {};
}

async function writeLink(db, kind, id, value) {
  await db.collection('integrationLinks').doc(linkDocId(kind, id)).set({
    ...value,
    updatedAt: Date.now()
  }, { merge: true });
}

async function ensurePartner(db, client, source, kind, sourceId) {
  const link = await readLink(db, `partner_${kind}`, sourceId);
  const values = {
    name: String(source.customerName || source.name || 'Umrah customer').trim(),
    is_company: kind === 'vendor'
  };
  if (kind === 'vendor') values.supplier_rank = 1;
  if (kind === 'customer' || kind === 'package') values.customer_rank = 1;
  const phone = String(source.phone || '').trim();
  const email = String(source.email || '').trim();
  const address = String(source.address || '').trim();
  if (phone) values.phone = phone;
  if (email) values.email = email;
  if (address) values.street = address;
  const details = [];
  if (source.notes) details.push(`Notes: ${String(source.notes).trim()}`);
  if (kind === 'customer') {
    if (source.passport) details.push(`Passport: ${String(source.passport).trim()}`);
    if (source.nationality) details.push(`Nationality: ${String(source.nationality).trim()}`);
    if (source.nid) details.push(`National ID: ${String(source.nid).trim()}`);
  }
  if (kind === 'vendor') {
    if (source.contact) details.push(`Contact person: ${String(source.contact).trim()}`);
    if (source.type) details.push(`Vendor type: ${String(source.type).trim()}`);
  }
  if (details.length) values.comment = details.join('\n').slice(0, 2000);

  if (link.partnerId) {
    await client.call('res.partner', 'write', { ids: [link.partnerId], vals: values });
    return link.partnerId;
  }

  const exactMatches = [];
  if (email) {
    exactMatches.push(...await client.call('res.partner', 'search_read', {
      domain: [['email', '=ilike', email]],
      fields: ['id', 'name'],
      limit: 2
    }));
  }
  if (!exactMatches.length && phone) {
    exactMatches.push(...await client.call('res.partner', 'search_read', {
      domain: [['phone', '=', phone]],
      fields: ['id', 'name'],
      limit: 2
    }));
  }

  const partnerId = exactMatches.length
    ? Number(exactMatches[0].id)
    : Number(await client.call('res.partner', 'create', { vals_list: [values] }));
  if (!Number.isInteger(partnerId) || partnerId <= 0) throw new Error('Odoo did not return a Contact ID.');
  if (exactMatches.length) {
    await client.call('res.partner', 'write', { ids: [partnerId], vals: values });
  }
  await writeLink(db, `partner_${kind}`, sourceId, { partnerId });
  return partnerId;
}

async function assertBdtJournal(client, journalId) {
  if (!journalId) throw new Error('Select an Odoo journal in Settings before syncing.');
  const rows = await client.call('account.journal', 'read', {
    ids: [Number(journalId)],
    fields: ['id', 'name', 'type', 'currency_id', 'company_id', 'inbound_payment_method_line_ids']
  });
  const journal = rows?.[0];
  if (!journal) throw new Error('The selected Odoo journal was not found.');

  let currencyId = idValue(journal.currency_id);
  const companyId = idValue(journal.company_id);
  if (!currencyId && companyId) {
    const companies = await client.call('res.company', 'read', {
      ids: [companyId],
      fields: ['currency_id']
    });
    currencyId = idValue(companies?.[0]?.currency_id);
  }
  if (!currencyId) throw new Error(`Could not determine the currency for journal "${journal.name}".`);
  const currencies = await client.call('res.currency', 'read', {
    ids: [currencyId],
    fields: ['name']
  });
  if (currencies?.[0]?.name !== 'BDT') {
    throw new Error(`Journal "${journal.name}" uses ${currencies?.[0]?.name || 'an unknown currency'}, but Umrah Builder amounts are BDT.`);
  }
  return journal;
}

async function assertSalesJournal(client, journalId) {
  const journal = await assertBdtJournal(client, journalId);
  if (journal.type !== 'sale') throw new Error(`"${journal.name}" is not an Odoo Sales journal.`);
  return journal;
}

async function assertServiceProduct(client, productId) {
  if (!productId) throw new Error('Select an Odoo service product in Settings first.');
  const rows = await client.call('product.product', 'read', {
    ids: [Number(productId)],
    fields: ['id', 'name', 'type', 'sale_ok', 'active']
  });
  const product = rows?.[0];
  if (!product || !product.active || !product.sale_ok || product.type !== 'service') {
    throw new Error('Choose an active Odoo service product enabled for Sales.');
  }
  return product;
}

async function getDocumentList(db) {
  const snapshot = await db.collection('settings').doc('documents').get();
  const value = snapshot.data()?.value;
  return Array.isArray(value) ? value : [];
}

async function getAppInvoice(db, invoiceId) {
  const docs = await getDocumentList(db);
  const invoice = docs.find(item => String(item.id) === String(invoiceId) && item.invoiceData);
  if (!invoice) throw new Error('App invoice was not found. Save it again and retry the Odoo sync.');
  return invoice;
}

async function syncOdooInvoiceRecord(db, client, settings, invoice) {
  const invoiceId = invoice.id;
  const data = invoice.invoiceData;
  const invoiceHash = hash({
    invoiceNo: data.invoiceNo,
    date: data.date,
    customerId: data.customerId || '',
    rows: data.rows,
    total: data.total
  });
  const link = await readLink(db, 'invoice', invoiceId);
  if (link.invoiceId) {
    if (link.hash !== invoiceHash) {
      throw new Error('This Odoo invoice has already been posted. Changes must be handled in Odoo with a credit note or adjustment.');
    }
    return { invoiceId: link.invoiceId, alreadySynced: true };
  }

  const journalId = Number(settings.salesJournalId);
  await assertSalesJournal(client, journalId);
  const productId = Number(settings.productId);
  await assertServiceProduct(client, productId);
  const rows = (data.rows || []).filter(row => safeNumber(row.amount || 0, 'Invoice line amount') > 0);
  if (!rows.length) throw new Error('Invoice has no billable lines.');
  const total = safeNumber(data.total, 'Invoice total');
  const sumRows = rows.reduce((sum, row) => sum + safeNumber(row.amount, 'Invoice line amount'), 0);
  if (Math.abs(sumRows - total) > 0.02) throw new Error('Invoice lines do not add up to the saved total.');

  let partnerId;
  if (data.customerId) {
    const customerSnapshot = await db.collection('customers').doc(String(data.customerId)).get();
    if (customerSnapshot.exists) {
      partnerId = await ensurePartner(db, client, customerSnapshot.data(), 'customer', data.customerId);
    }
  }
  if (!partnerId && data.packageId) {
    const packageLink = await readLink(db, 'package', data.packageId);
    partnerId = Number(packageLink.partnerId) || null;
  }
  if (!partnerId) {
    partnerId = await ensurePartner(db, client, {
      name: data.customerName,
      customerName: data.customerName
    }, 'invoice', invoiceId);
  }

  const marker = `UmrahBuilder invoice ${invoiceId}`;
  const existing = await client.call('account.move', 'search_read', {
    domain: [['invoice_origin', '=', marker], ['move_type', '=', 'out_invoice']],
    fields: ['id', 'state'],
    limit: 1
  });
  let invoiceRecordId;
  if (existing.length && existing[0].state === 'posted') {
    invoiceRecordId = Number(existing[0].id);
    await writeLink(db, 'invoice', invoiceId, { invoiceId: invoiceRecordId, hash: invoiceHash });
    return { invoiceId: invoiceRecordId, alreadySynced: true };
  }
  if (existing.length && existing[0].state !== 'draft') {
    throw new Error('A matching Odoo invoice exists in a non-editable state. Review it in Odoo before retrying.');
  }

  let linkedSaleLineId = null;
  const packageIds = data.packageIds || [];
  if (packageIds.length === 1) {
    const packageId = String(packageIds[0]);
    const packageSnapshot = await db.collection('packages').doc(packageId).get();
    const packageLink = await readLink(db, 'package', packageId);
    if (packageSnapshot.exists
      && packageLink.saleOrderLineId
      && Math.abs(Number(packageSnapshot.data().grandTotal) - total) <= 0.02) {
      linkedSaleLineId = Number(packageLink.saleOrderLineId);
    }
  }
  const invoiceLines = linkedSaleLineId
    ? [[0, 0, {
      product_id: productId,
      name: rows.map(row => [row.name, row.ref, row.detail].filter(Boolean).join(' · ')).filter(Boolean).join('; ').slice(0, 500) || data.serviceType || 'Umrah service',
      quantity: 1,
      price_unit: total,
      sale_line_ids: [[6, 0, [linkedSaleLineId]]]
    }]]
    : rows.map(row => [0, 0, {
      product_id: productId,
      name: [row.name, row.ref, row.detail].filter(Boolean).join(' · ').slice(0, 500) || data.serviceType || 'Umrah service',
      quantity: 1,
      price_unit: safeNumber(row.amount, 'Invoice line amount')
    }]);

  const values = {
      move_type: 'out_invoice',
      partner_id: partnerId,
      journal_id: journalId,
      invoice_date: data.date,
      ref: String(data.invoiceNo || invoiceId).slice(0, 200),
      invoice_origin: marker,
      invoice_line_ids: existing.length ? [[5, 0, 0], ...invoiceLines] : invoiceLines
  };
  if (existing.length) {
    invoiceRecordId = Number(existing[0].id);
    await client.call('account.move', 'write', { ids: [invoiceRecordId], vals: values });
  } else {
    invoiceRecordId = Number(await client.call('account.move', 'create', { vals_list: [values] }));
  }
  if (!Number.isInteger(invoiceRecordId) || invoiceRecordId <= 0) throw new Error('Odoo did not return an invoice ID.');
  const totals = await client.call('account.move', 'read', {
    ids: [invoiceRecordId],
    fields: ['amount_total', 'state']
  });
  if (!totals?.[0] || Math.abs(Number(totals[0].amount_total) - total) > 0.02) {
    if (!existing.length) {
      try {
        await client.call('account.move', 'unlink', { ids: [invoiceRecordId] });
      } catch (error) {
        console.error('Could not remove mismatched draft invoice:', error);
      }
    }
    throw new Error('Odoo calculated a different invoice total. Check the selected product tax settings; invoice was not posted.');
  }
  await client.call('account.move', 'action_post', { ids: [invoiceRecordId] });
  await writeLink(db, 'invoice', invoiceId, { invoiceId: invoiceRecordId, hash: invoiceHash });
  return { invoiceId: invoiceRecordId, alreadySynced: false };
}

exports.getSettings = async (request, { db }) => {
  await requireRole(db, request, ['admin']);
  const settings = await readSettings(db);
  if (settings.paymentJournals && Object.keys(settings.paymentJournals).length) {
    await db.collection('integrationSettings').doc('odoo').set({ paymentJournals: {} }, { merge: true });
  }
  return {
    baseUrl: ODOO_URL,
    productId: settings.productId || '',
    salesJournalId: settings.salesJournalId || '',
    connected: Boolean(settings.productId && settings.salesJournalId)
  };
};

exports.getLinkStatus = async (request, { db }) => {
  await requireRole(db, request, ['admin', 'accountant', 'staff']);
  const kind = String(request.data?.kind || '');
  const id = String(request.data?.id || '');
  const linkFields = {
    package: ['saleOrderId', 'crmLeadId', 'packageInvoiceId'],
    invoice: ['invoiceId'],
    payment: ['paymentId']
  };
  if (!id || !Object.prototype.hasOwnProperty.call(linkFields, kind)) {
    throw new Error('A valid Odoo record type and ID are required.');
  }
  const link = await readLink(db, kind, id);
  return { linked: linkFields[kind].some(field => Boolean(link[field])) };
};

exports.saveSettings = async (request, { db }) => {
  await requireRole(db, request, ['admin']);
  const data = request.data || {};
  const productId = Number(data.productId);
  const salesJournalId = Number(data.salesJournalId);
  if (!Number.isInteger(productId) || productId <= 0) throw new Error('Select an Odoo service product.');
  if (!Number.isInteger(salesJournalId) || salesJournalId <= 0) throw new Error('Select an Odoo sales journal.');
  await db.collection('integrationSettings').doc('odoo').set({
    baseUrl: ODOO_URL,
    productId,
    salesJournalId,
    paymentJournals: {},
    updatedAt: Date.now(),
    updatedBy: request.auth.uid
  }, { merge: true });
  return { saved: true };
};

exports.testConnection = async (request, context) => {
  await requireRole(context.db, request, ['admin']);
  const settings = await readSettings(context.db);
  settings.baseUrl = ODOO_URL;
  const client = clientFor(settings, context.apiKey);
  await client.call('res.partner', 'search_count', { domain: [] });
  let version = 'Odoo 20';
  try {
    const response = await fetch(`${ODOO_URL}/web/webclient/version_info`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'call', params: {}, id: 1 }),
      signal: AbortSignal.timeout(10000)
    });
    const data = await response.json();
    version = data.result?.server_version || version;
  } catch (error) {
    console.warn('Odoo version endpoint unavailable:', error.message);
  }
  return { connected: true, version };
};

exports.getCatalog = async (request, context) => {
  await requireRole(context.db, request, ['admin']);
  const settings = await readSettings(context.db);
  settings.baseUrl = ODOO_URL;
  const client = clientFor(settings, context.apiKey);
  const [products, journals] = await Promise.all([
    client.call('product.product', 'search_read', {
    domain: [['sale_ok', '=', true], ['active', '=', true], ['type', '=', 'service']],
      fields: ['id', 'name', 'default_code', 'type'],
      limit: 500,
      order: 'name'
    }),
    client.call('account.journal', 'search_read', {
      domain: [['type', '=', 'sale'], ['active', '=', true]],
      fields: ['id', 'name', 'type', 'code', 'currency_id', 'company_id'],
      limit: 200,
      order: 'name'
    })
  ]);
  return { products, journals };
};

exports.syncContact = async (request, context) => {
  const { db } = context;
  await requireRole(db, request, ['admin', 'accountant']);
  const customerId = String(request.data?.customerId || '');
  if (!customerId) throw new Error('Customer ID is required.');
  const snapshot = await db.collection('customers').doc(customerId).get();
  if (!snapshot.exists) throw new Error('Customer record was not found.');
  const settings = await readSettings(db);
  const client = clientFor({ ...settings, baseUrl: ODOO_URL }, context.apiKey);
  const partnerId = await ensurePartner(db, client, snapshot.data(), 'customer', customerId);
  return { partnerId };
};

exports.syncAllCustomers = async (request, context) => {
  const { db } = context;
  await requireRole(db, request, ['admin', 'accountant']);
  const settings = await readSettings(db);
  const client = clientFor({ ...settings, baseUrl: ODOO_URL }, context.apiKey);
  const suppliedCustomers = Array.isArray(request.data?.customers) ? request.data.customers : null;
  const customers = suppliedCustomers
    ? suppliedCustomers.map(customer => ({ ...customer, id: String(customer.id || '') }))
        .filter(customer => customer.id)
    : (typeof db.collection('customers').list === 'function'
      ? await db.collection('customers').list()
      : []);
  const results = [];
  for (const customer of customers) {
    const customerId = String(customer.id || '');
    try {
      const values = typeof customer.data === 'function' ? customer.data() : customer;
      if (!String(values?.customerName || values?.name || '').trim()) {
        results.push({ customerId, skipped: true, reason: 'Customer name is missing.' });
        continue;
      }
      const partnerId = await ensurePartner(db, client, values, 'customer', customerId);
      results.push({ customerId, partnerId });
    } catch (error) {
      results.push({
        customerId,
        skipped: true,
        reason: String(error.message || 'Customer sync failed.').slice(0, 500)
      });
    }
  }
  return {
    total: results.length,
    synced: results.filter(result => !result.skipped).length,
    skipped: results.filter(result => result.skipped).length,
    results
  };
};

exports.syncVendor = async (request, context) => {
  const { db } = context;
  await requireRole(db, request, ['admin', 'accountant']);
  const vendorId = String(request.data?.vendorId || '');
  if (!vendorId) throw new Error('Vendor ID is required.');
  const snapshot = await db.collection('vendors').doc(vendorId).get();
  if (!snapshot.exists) throw new Error('Vendor record was not found.');
  const settings = await readSettings(db);
  const client = clientFor({ ...settings, baseUrl: ODOO_URL }, context.apiKey);
  const partnerId = await ensurePartner(db, client, snapshot.data(), 'vendor', vendorId);
  return { partnerId };
};

exports.syncAllVendors = async (request, context) => {
  const { db } = context;
  await requireRole(db, request, ['admin', 'accountant']);
  const settings = await readSettings(db);
  const client = clientFor({ ...settings, baseUrl: ODOO_URL }, context.apiKey);
  const suppliedVendors = Array.isArray(request.data?.vendors) ? request.data.vendors : null;
  let vendors;
  if (suppliedVendors) {
    vendors = suppliedVendors.map(vendor => ({
      id: String(vendor.id || ''),
      exists: Boolean(vendor?.id),
      data: () => vendor
    })).filter(vendor => vendor.exists);
  } else {
    vendors = typeof db.collection('vendors').list === 'function'
      ? await db.collection('vendors').list()
      : [];
  }
  const results = [];
  for (const snapshot of vendors) {
    try {
      const vendor = snapshot.data();
      if (!String(vendor?.name || '').trim()) {
        results.push({ vendorId: snapshot.id, skipped: true, reason: 'Vendor name is missing.' });
        continue;
      }
      const partnerId = await ensurePartner(db, client, vendor, 'vendor', snapshot.id);
      results.push({ vendorId: snapshot.id, partnerId });
    } catch (error) {
      results.push({
        vendorId: snapshot.id,
        skipped: true,
        reason: String(error.message || 'Vendor sync failed.').slice(0, 500)
      });
    }
  }
  return {
    total: results.length,
    synced: results.filter(result => !result.skipped).length,
    skipped: results.filter(result => result.skipped).length,
    results
  };
};

exports.syncLead = async (request, context) => {
  const { db } = context;
  await requireRole(db, request, ['admin']);
  const leadId = String(request.data?.leadId || '');
  if (!leadId) throw new Error('Lead ID is required.');
  const snapshot = await db.collection('followups').doc(leadId).get();
  if (!snapshot.exists) throw new Error('Follow-up lead was not found.');
  const lead = snapshot.data();
  const settings = await readSettings(db);
  const client = clientFor({ ...settings, baseUrl: ODOO_URL }, context.apiKey);
  const marker = `UmrahBuilder follow-up ${leadId}`;
  const link = await readLink(db, 'lead', leadId);
  const values = {
    name: String(lead.subject || lead.packageInterest || `Umrah enquiry: ${lead.name || ''}`).slice(0, 200),
    type: 'lead',
    contact_name: String(lead.name || '').slice(0, 200),
    phone: String(lead.phone || '').slice(0, 64),
    email_from: String(lead.email || '').slice(0, 200),
    expected_revenue: safeNumber(lead.estimatedValue || 0, 'Lead estimated value'),
    description: [
      marker,
      `Source: ${lead.source || 'Not specified'}`,
      `Service interest: ${lead.serviceInterest || 'Not specified'}`,
      `Status: ${lead.status || 'new'}`,
      lead.notes ? `Notes: ${lead.notes}` : ''
    ].filter(Boolean).join('\n').slice(0, 4000)
  };
  let leadOdooId = Number(link.leadId) || null;
  if (!leadOdooId) {
    const matching = await client.call('crm.lead', 'search_read', {
      domain: [['description', 'ilike', marker]],
      fields: ['id'],
      limit: 1
    });
    leadOdooId = matching.length ? Number(matching[0].id) : null;
  }
  if (leadOdooId) {
    await client.call('crm.lead', 'write', { ids: [leadOdooId], vals: values });
  } else {
    leadOdooId = Number(await client.call('crm.lead', 'create', { vals_list: [values] }));
  }
  if (!Number.isInteger(leadOdooId) || leadOdooId <= 0) throw new Error('Odoo did not return a CRM Lead ID.');
  await writeLink(db, 'lead', leadId, { leadId: leadOdooId });
  return { leadId: leadOdooId };
};

function packageBreakdown(pkg) {
  const lines = [
    `Package: ${pkg.name || 'Umrah package'}`,
    `Reference: ${pkg.refNo || 'Not set'}`,
    `Travel dates: ${pkg.checkIn || pkg.start || 'Not set'} to ${pkg.checkOut || pkg.end || 'Not set'}`,
    `Passengers: ${Number(pkg.paxAdult || 0)} adults, ${Number(pkg.paxChild || 0)} children, ${Number(pkg.paxInfant || 0)} infants`
  ];
  const addItems = (label, items, describe) => {
    const descriptions = (Array.isArray(items) ? items : []).map(describe).filter(Boolean);
    if (descriptions.length) lines.push(`${label}: ${descriptions.join('; ')}`);
  };
  const describeHotel = item => {
    const rooms = (Array.isArray(item.rooms) ? item.rooms : []).map(room =>
      `${room.type || 'room'} ${Number(room.adults || 0) + Number(room.children || 0)} pax × ${Number(room.nights || 0)} nights`
    );
    return `${item.name || item.hotelName || 'Hotel'}${rooms.length ? ` (${rooms.join(', ')})` : ''}`;
  };
  addItems('Makkah hotels', pkg.makkahHotels, describeHotel);
  addItems('Madinah hotels', pkg.madinahHotels, describeHotel);
  addItems('Flights', pkg.flights, item =>
    [item.airline, item.flightNo, item.sector || item.route || [item.from, item.to].filter(Boolean).join(' → '), item.departureDate || item.date]
      .filter(Boolean).join(' · ')
  );
  addItems('Transport', pkg.transports, item =>
    [item.vehicle, item.from, item.to, item.vehicleCount ? `${item.vehicleCount} vehicle(s)` : '']
      .filter(Boolean).join(' · ')
  );
  addItems('Visa', pkg.visas, item => item.name || item.type || item.visaType || 'Visa');
  addItems('Services', pkg.services, item => item.name || item.serviceName || item.title || 'Service');
  addItems('Ziyarah', pkg.ziyarahTransport, item =>
    [item.name || item.route || 'Ziyarah', item.vehicle, item.cars ? `${item.cars} car(s)` : '']
      .filter(Boolean).join(' · ')
  );
  addItems('Itinerary', pkg.itinerary, item =>
    [item.day ? `Day ${item.day}` : '', item.title, item.description].filter(Boolean).join(': ')
  );
  return lines.join('\n').slice(0, 3500);
}

function dhakaDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

exports.syncPackage = async (request, context) => {
  const { db } = context;
  await requireRole(db, request, ['admin', 'accountant']);
  const packageId = String(request.data?.packageId || '');
  if (!packageId) throw new Error('Package ID is required.');
  const snapshot = await db.collection('packages').doc(packageId).get();
  if (!snapshot.exists) throw new Error('Package record was not found.');
  const pkg = snapshot.data();
  const settings = await readSettings(db);
  const client = clientFor({ ...settings, baseUrl: ODOO_URL }, context.apiKey);
  const packageLink = await readLink(db, 'package', packageId);
  if (packageLink.saleOrderId && !packageLink.packageInvoiceId) {
    throw new Error('This package has a linked legacy Odoo Sales Order. Review it in Odoo before creating a separate customer invoice.');
  }
  if (pkg.status === 'Cancelled' && packageLink.packageInvoiceId) {
    throw new Error('This booking already has a posted Odoo invoice. Cancel it or issue a credit note in Odoo first.');
  }

  const customerSnapshot = pkg.customerId
    ? await db.collection('customers').doc(String(pkg.customerId)).get()
    : null;
  const customer = customerSnapshot?.exists ? customerSnapshot.data() : {
    customerName: pkg.customerName,
    name: pkg.customerName,
    phone: pkg.customerPhone,
    email: pkg.customerEmail
  };
  const partnerId = await ensurePartner(
    db,
    client,
    customer,
    customerSnapshot?.exists ? 'customer' : 'package',
    customerSnapshot?.exists ? pkg.customerId : packageId
  );
  const marker = `UmrahBuilder package ${packageId}`;
  const breakdown = packageBreakdown(pkg);
  const contactName = String(pkg.customerName || customer.customerName || customer.name || '');
  const leadValues = {
    name: `Umrah Package Request - ${contactName || pkg.name || packageId}`.slice(0, 200),
    type: 'lead',
    contact_name: contactName.slice(0, 200),
    phone: String(pkg.customerPhone || customer.phone || '').slice(0, 64),
    email_from: String(pkg.customerEmail || customer.email || '').slice(0, 200),
    expected_revenue: safeNumber(pkg.grandTotal || 0, 'Package total'),
    description: [
      marker,
      `Status: ${pkg.status || 'Draft'}`,
      breakdown,
      pkg.specialRequest ? `Special request: ${pkg.specialRequest}` : '',
      pkg.notes ? `Notes: ${pkg.notes}` : ''
    ].filter(Boolean).join('\n').slice(0, 4000)
  };
  let crmLeadId = Number(packageLink.crmLeadId) || null;
  if (!crmLeadId) {
    const matching = await client.call('crm.lead', 'search_read', {
      domain: [['description', 'ilike', marker]],
      fields: ['id'],
      limit: 1
    });
    crmLeadId = matching.length ? Number(matching[0].id) : null;
  }
  if (crmLeadId) {
    await client.call('crm.lead', 'write', { ids: [crmLeadId], vals: leadValues });
  } else {
    crmLeadId = Number(await client.call('crm.lead', 'create', { vals_list: [leadValues] }));
  }
  if (!Number.isInteger(crmLeadId) || crmLeadId <= 0) throw new Error('Odoo did not return a CRM Lead ID.');
  await writeLink(db, 'package', packageId, { crmLeadId, partnerId });

  const confirmedStatuses = ['Confirmed', 'Paid', 'Visa Processing', 'Ticketed', 'Completed'];
  if (!confirmedStatuses.includes(pkg.status)) return { crmLeadId };
  if (!settings.productId || !settings.salesJournalId) {
    return {
      crmLeadId,
      warning: 'The CRM lead synced, but no customer invoice was created. Configure the Odoo service product and Sales journal.'
    };
  }

  const amount = safeNumber(pkg.grandTotal, 'Package total');
  if (amount <= 0) throw new Error('Confirmed package total must be greater than zero before invoicing.');
  const invoiceDate = packageLink.invoiceDate || dhakaDate();
  if (!packageLink.invoiceDate) {
    await writeLink(db, 'package', packageId, { invoiceDate });
  }
  const invoiceSourceId = `booking-${packageId}`;
  const invoice = {
    id: invoiceSourceId,
    invoiceData: {
      invoiceNo: pkg.refNo || packageId,
      date: invoiceDate,
      customerId: pkg.customerId || '',
      customerName: pkg.customerName || '',
      packageId,
      serviceType: pkg.name || 'Umrah package',
      rows: [{
        name: pkg.name || 'Umrah package',
        ref: pkg.refNo || packageId,
        detail: breakdown,
        amount
      }],
      total: amount,
      packageIds: []
    }
  };
  const invoiceResult = await syncOdooInvoiceRecord(db, client, settings, invoice);
  await writeLink(db, 'package', packageId, {
    crmLeadId,
    partnerId,
    packageInvoiceId: invoiceResult.invoiceId
  });
  return {
    crmLeadId,
    invoiceId: invoiceResult.invoiceId,
    invoiceAlreadySynced: invoiceResult.alreadySynced
  };
};

exports.syncInvoice = async (request, context) => {
  const { db } = context;
  await requireRole(db, request, ['admin', 'accountant']);
  const invoiceId = String(request.data?.invoiceId || '');
  if (!invoiceId) throw new Error('Invoice ID is required.');
  const settings = await readSettings(db);
  const client = clientFor({ ...settings, baseUrl: ODOO_URL }, context.apiKey);
  const invoice = await getAppInvoice(db, invoiceId);
  return syncOdooInvoiceRecord(db, client, settings, invoice);
};

exports._private = {
  OdooError,
  idValue,
  safeNumber,
  linkDocId,
  clientFor
};
