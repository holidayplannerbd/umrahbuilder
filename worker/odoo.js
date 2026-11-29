const crypto = require('node:crypto');

class OdooError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const ODOO_URL = 'https://holiday-planner.odoo.com';
const PAYMENT_METHODS = ['Cash', 'Bank Transfer', 'bKash', 'Nagad', 'Rocket', 'Cheque', 'Other'];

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

async function findInvoiceForPayment(db, client, customer, payment) {
  if (payment.invoiceId) {
    const link = await readLink(db, 'invoice', payment.invoiceId);
    if (link.invoiceId) return Number(link.invoiceId);
  }

  if (payment.packageId) {
    const docs = await getDocumentList(db);
    const invoice = docs
      .filter(item => item.invoiceData
        && String(item.invoiceData.customerId || '') === String(customer.id)
        && (item.invoiceData.packageIds || []).some(id => String(id) === String(payment.packageId)))
      .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))[0];
    if (invoice) {
      const link = await readLink(db, 'invoice', invoice.id);
      if (link.invoiceId) return Number(link.invoiceId);
    }
  }
  return null;
}

async function reconcilePayment(client, invoiceId, paymentId) {
  const invoiceRows = await client.call('account.move', 'read', {
    ids: [invoiceId],
    fields: ['state', 'amount_residual', 'line_ids']
  });
  const invoice = invoiceRows?.[0];
  if (!invoice || invoice.state !== 'posted') throw new Error('Linked Odoo invoice is not posted; payment cannot be reconciled.');
  const residual = safeNumber(invoice.amount_residual, 'Odoo invoice balance');
  if (residual <= 0) throw new Error('Linked Odoo invoice is already fully paid.');

  const paymentRows = await client.call('account.payment', 'read', {
    ids: [paymentId],
    fields: ['state', 'move_id']
  });
  const payment = paymentRows?.[0];
  if (!payment || !['paid', 'reconciled'].includes(payment.state)) {
    throw new Error('Odoo payment was not posted successfully.');
  }
  const paymentMoveId = idValue(payment.move_id);
  if (!paymentMoveId) throw new Error('Odoo payment has no accounting move to reconcile.');

  const [invoiceLines, paymentLines] = await Promise.all([
    client.call('account.move.line', 'search_read', {
      domain: [['move_id', '=', invoiceId], ['display_type', '=', 'payment_term'], ['reconciled', '=', false]],
      fields: ['id', 'account_id', 'amount_residual'],
      limit: 50
    }),
    client.call('account.move.line', 'search_read', {
      domain: [['move_id', '=', paymentMoveId], ['display_type', '=', 'payment_term'], ['reconciled', '=', false]],
      fields: ['id', 'account_id', 'amount_residual'],
      limit: 50
    })
  ]);
  if (!paymentLines.length || !invoiceLines.length) return;
  const paymentAccountIds = new Set(paymentLines.map(line => idValue(line.account_id)));
  const invoiceLineIds = invoiceLines
    .filter(line => paymentAccountIds.has(idValue(line.account_id)))
    .map(line => Number(line.id));
  const invoiceAccounts = new Set(invoiceLines.map(line => idValue(line.account_id)));
  const paymentLineIds = paymentLines
    .filter(line => invoiceAccounts.has(idValue(line.account_id)))
    .map(line => Number(line.id));
  const lineIds = [...new Set([...invoiceLineIds, ...paymentLineIds])];
  if (lineIds.length < 2) throw new Error('Could not match the Odoo invoice and payment receivable accounts.');
  await client.call('account.move.line', 'reconcile', { ids: lineIds });
}

async function paymentSyncRecord(db, client, settings, customerId, paymentId) {
  const customerSnapshot = await db.collection('customers').doc(String(customerId)).get();
  if (!customerSnapshot.exists) throw new Error('Customer record was not found.');
  const customer = { ...customerSnapshot.data(), id: customerSnapshot.id };
  const payment = (customer.payments || []).find(item => String(item.id) === String(paymentId));
  if (!payment) throw new Error('Customer payment was not found.');
  const amount = safeNumber(payment.amount, 'Payment amount');
  if (!amount) throw new Error('Payment amount must be greater than zero.');
  const paymentHash = hash({
    customerId,
    amount,
    date: payment.date || '',
    method: payment.method || '',
    reference: payment.reference || '',
    notes: payment.notes || '',
    packageId: payment.packageId || '',
    invoiceId: payment.invoiceId || ''
  });

  const link = await readLink(db, 'payment', paymentId);
  if (link.paymentId) {
    if (link.hash !== paymentHash) {
      throw new Error('This Odoo payment is already posted. Correct it in Odoo instead of editing the app payment.');
    }
    return { paymentId: link.paymentId, alreadySynced: true };
  }

  const journalId = Number(settings.paymentJournals?.[payment.method]) || 0;
  if (!journalId) {
    return {
      skipped: true,
      reason: `No Odoo journal is mapped for ${payment.method || 'this'} payments.`
    };
  }
  const journal = await assertBdtJournal(client, journalId);
  const methodLineId = idValue(journal.inbound_payment_method_line_ids?.[0]);
  if (!methodLineId) throw new Error(`Odoo journal "${journal.name}" has no inbound payment method configured.`);
  const partnerId = await ensurePartner(db, client, customer, 'customer', customerId);
  const invoiceId = await findInvoiceForPayment(db, client, customer, payment);
  if (invoiceId) {
    const invoices = await client.call('account.move', 'read', {
      ids: [invoiceId],
      fields: ['state', 'amount_residual', 'partner_id']
    });
    const invoice = invoices?.[0];
    if (!invoice || invoice.state !== 'posted') throw new Error('Linked Odoo invoice is not posted.');
    if (idValue(invoice.partner_id) !== partnerId) throw new Error('Payment customer does not match the Odoo invoice customer.');
    if (amount > safeNumber(invoice.amount_residual, 'Odoo invoice balance') + 0.01) {
      throw new Error('Payment is greater than the outstanding Odoo invoice balance.');
    }
  }

  const reference = `UmrahBuilder payment ${String(paymentId).slice(0, 100)}`;
  const existing = await client.call('account.payment', 'search_read', {
    domain: [['memo', '=', reference]],
    fields: ['id', 'state', 'amount', 'partner_id'],
    limit: 1
  });
  let odooPaymentId;
  if (existing.length) {
    odooPaymentId = Number(existing[0].id);
    if (Math.abs(Number(existing[0].amount) - amount) > 0.01
      || idValue(existing[0].partner_id) !== partnerId) {
      throw new Error('A different Odoo payment already uses this integration reference. Review it in Odoo before retrying.');
    }
    if (!['paid', 'reconciled'].includes(existing[0].state)) {
      await client.call('account.payment', 'action_post', { ids: [odooPaymentId] });
    }
  } else {
    odooPaymentId = Number(await client.call('account.payment', 'create', {
      vals_list: [{
        payment_type: 'inbound',
        partner_type: 'customer',
        partner_id: partnerId,
        amount,
        date: payment.date,
        journal_id: journalId,
        payment_method_line_id: methodLineId,
        memo: reference
      }]
    }));
    if (!Number.isInteger(odooPaymentId) || odooPaymentId <= 0) throw new Error('Odoo did not return a payment ID.');
    await client.call('account.payment', 'action_post', { ids: [odooPaymentId] });
  }

  if (invoiceId) await reconcilePayment(client, invoiceId, odooPaymentId);
  await writeLink(db, 'payment', paymentId, { paymentId: odooPaymentId, invoiceId, hash: paymentHash });
  return { paymentId: odooPaymentId, invoiceId, alreadySynced: false };
}

exports.getSettings = async (request, { db }) => {
  await requireRole(db, request, ['admin']);
  const settings = await readSettings(db);
  return {
    baseUrl: ODOO_URL,
    productId: settings.productId || '',
    salesJournalId: settings.salesJournalId || '',
    paymentJournals: settings.paymentJournals || {},
    connected: Boolean(settings.productId && settings.salesJournalId)
  };
};

exports.getLinkStatus = async (request, { db }) => {
  await requireRole(db, request, ['admin', 'accountant', 'staff']);
  const kind = String(request.data?.kind || '');
  const id = String(request.data?.id || '');
  const linkFields = {
    package: 'saleOrderId',
    invoice: 'invoiceId',
    payment: 'paymentId'
  };
  if (!id || !Object.prototype.hasOwnProperty.call(linkFields, kind)) {
    throw new Error('A valid Odoo record type and ID are required.');
  }
  const link = await readLink(db, kind, id);
  return { linked: Boolean(link[linkFields[kind]]) };
};

exports.saveSettings = async (request, { db }) => {
  await requireRole(db, request, ['admin']);
  const data = request.data || {};
  const productId = Number(data.productId);
  const salesJournalId = Number(data.salesJournalId);
  if (!Number.isInteger(productId) || productId <= 0) throw new Error('Select an Odoo service product.');
  if (!Number.isInteger(salesJournalId) || salesJournalId <= 0) throw new Error('Select an Odoo sales journal.');
  const paymentJournals = {};
  for (const method of PAYMENT_METHODS) {
    const rawJournalId = data.paymentJournals?.[method];
    if (rawJournalId === undefined || rawJournalId === null || rawJournalId === '') continue;
    const journalId = Number(rawJournalId);
    if (!Number.isInteger(journalId) || journalId <= 0) {
      throw new Error(`Select an Odoo journal for ${method} payments.`);
    }
    paymentJournals[method] = journalId;
  }
  await db.collection('integrationSettings').doc('odoo').set({
    baseUrl: ODOO_URL,
    productId,
    salesJournalId,
    paymentJournals,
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
      domain: [['type', 'in', ['sale', 'bank', 'cash']], ['active', '=', true]],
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

exports.syncPackage = async (request, context) => {
  const { db } = context;
  await requireRole(db, request, ['admin', 'accountant']);
  const packageId = String(request.data?.packageId || '');
  if (!packageId) throw new Error('Package ID is required.');
  const snapshot = await db.collection('packages').doc(packageId).get();
  if (!snapshot.exists) throw new Error('Package record was not found.');
  const pkg = snapshot.data();
  const settings = await readSettings(db);
  if (!settings.productId || !settings.salesJournalId) {
    throw new Error('Configure the Odoo service product and sales journal in Settings first.');
  }
  const client = clientFor({ ...settings, baseUrl: ODOO_URL }, context.apiKey);
  const journal = await assertSalesJournal(client, Number(settings.salesJournalId));
  const customerSnapshot = pkg.customerId
    ? await db.collection('customers').doc(String(pkg.customerId)).get()
    : null;
  const partner = customerSnapshot?.exists ? customerSnapshot.data() : {
    customerName: pkg.customerName,
    name: pkg.customerName,
    phone: pkg.customerPhone,
    email: pkg.customerEmail
  };
  const partnerId = await ensurePartner(
    db,
    client,
    partner,
    customerSnapshot?.exists ? 'customer' : 'package',
    customerSnapshot?.exists ? pkg.customerId : packageId
  );
  const product = await assertServiceProduct(client, Number(settings.productId));
  const amount = safeNumber(pkg.grandTotal, 'Package total');
  if (amount <= 0) throw new Error('Package total must be greater than zero.');
  const orderHash = hash({
    name: pkg.name,
    refNo: pkg.refNo,
    partnerId,
    productId: product.id,
    journalId: Number(settings.salesJournalId),
    amount
  });
  const link = await readLink(db, 'package', packageId);
  let orderId = Number(link.saleOrderId) || null;
  const orderLine = [0, 0, {
    product_id: product.id,
    name: `${pkg.refNo || packageId} · ${pkg.name || 'Umrah package'}`.slice(0, 500),
    product_uom_qty: 1,
    price_unit: amount
  }];
  const orderValues = {
    partner_id: partnerId,
    journal_id: Number(settings.salesJournalId),
    client_order_ref: `UmrahBuilder package ${packageId}`,
    origin: String(pkg.refNo || packageId).slice(0, 200),
    order_line: [[5, 0, 0], orderLine]
  };
  if (orderId) {
    const existing = await client.call('sale.order', 'read', {
      ids: [orderId],
      fields: ['id', 'state']
    });
    const order = existing?.[0];
    if (!order) throw new Error('The linked Odoo quotation no longer exists.');
    if (order.state === 'draft' || order.state === 'sent') {
      await client.call('sale.order', 'write', { ids: [orderId], vals: orderValues });
    } else if (link.hash !== orderHash) {
      throw new Error('This Odoo sales order is already confirmed. Update it in Odoo to avoid changing a confirmed order automatically.');
    }
  } else {
    const matching = await client.call('sale.order', 'search_read', {
      domain: [['client_order_ref', '=', `UmrahBuilder package ${packageId}`]],
      fields: ['id', 'state'],
      limit: 1
    });
    if (matching.length) {
      orderId = Number(matching[0].id);
      if (matching[0].state !== 'draft' && matching[0].state !== 'sent') {
        throw new Error('A matching confirmed Odoo sales order exists but is not linked. Please review it in Odoo before retrying.');
      }
      await client.call('sale.order', 'write', { ids: [orderId], vals: orderValues });
    } else {
      orderId = Number(await client.call('sale.order', 'create', {
        vals_list: [{ ...orderValues, order_line: [orderLine] }]
      }));
    }
  }
  if (!Number.isInteger(orderId) || orderId <= 0) throw new Error('Odoo did not return a Sales Order ID.');

  const orderTotals = await client.call('sale.order', 'read', {
    ids: [orderId],
    fields: ['amount_total', 'state', 'order_line']
  });
  if (!orderTotals?.[0] || Math.abs(Number(orderTotals[0].amount_total) - amount) > 0.02) {
    throw new Error(`Odoo quotation total differs from the app amount for "${product.name}". Check its tax settings before confirming.`);
  }

  const orderState = orderTotals[0].state;
  if (pkg.status === 'Cancelled') {
    if (orderState === 'draft' || orderState === 'sent') {
      await client.call('sale.order', 'action_cancel', { ids: [orderId] });
    } else if (orderState !== 'cancel') {
      throw new Error('The Odoo sales order is already confirmed; cancel it and issue any required credit note in Odoo.');
    }
  } else if (orderState === 'cancel') {
    throw new Error('The linked Odoo sales order is cancelled. Review it in Odoo before changing the app booking.');
  } else {
    const confirmedStatuses = ['Confirmed', 'Paid', 'Visa Processing', 'Ticketed', 'Completed'];
    if (confirmedStatuses.includes(pkg.status) && (orderState === 'draft' || orderState === 'sent')) {
      await client.call('sale.order', 'action_confirm', { ids: [orderId] });
    }
  }
  await writeLink(db, 'package', packageId, {
    saleOrderId: orderId,
    saleOrderLineId: idValue(orderTotals[0].order_line?.[0]),
    partnerId,
    salesJournalId: journal.id,
    hash: orderHash
  });
  return { saleOrderId: orderId };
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

exports.syncPayment = async (request, context) => {
  const { db } = context;
  await requireRole(db, request, ['admin', 'accountant']);
  const customerId = String(request.data?.customerId || '');
  const paymentId = String(request.data?.paymentId || '');
  if (!customerId || !paymentId) throw new Error('Customer ID and payment ID are required.');
  const settings = await readSettings(db);
  const client = clientFor({ ...settings, baseUrl: ODOO_URL }, context.apiKey);
  return paymentSyncRecord(db, client, settings, customerId, paymentId);
};

exports._private = {
  OdooError,
  PAYMENT_METHODS,
  idValue,
  safeNumber,
  linkDocId,
  clientFor
};
