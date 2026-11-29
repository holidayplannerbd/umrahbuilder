const crypto = require('node:crypto');

class OdooError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const ODOO_URL = 'https://holiday-planner.odoo.com';
const PAYMENT_METHODS = ['Cash', 'Bank Transfer', 'bKash', 'Nagad', 'Rocket', 'Cheque', 'Other'];
const CONFIRMED_PACKAGE_STATUSES = ['Confirmed', 'Paid', 'Visa Processing', 'Ticketed', 'Completed'];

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
    fields: [
      'id',
      'name',
      'type',
      'currency_id',
      'company_id',
      'inbound_payment_method_line_ids',
      'outbound_payment_method_line_ids'
    ]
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

async function assertPurchaseJournal(client, journalId) {
  const journal = await assertBdtJournal(client, journalId);
  if (journal.type !== 'purchase') throw new Error(`"${journal.name}" is not an Odoo Purchase journal.`);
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

async function assertExpenseProduct(client, productId) {
  if (!productId) throw new Error('Select an Odoo purchase expense product in Settings first.');
  const rows = await client.call('product.product', 'read', {
    ids: [Number(productId)],
    fields: ['id', 'name', 'type', 'purchase_ok', 'active']
  });
  const product = rows?.[0];
  if (!product || !product.active || !product.purchase_ok || product.type !== 'service') {
    throw new Error('Choose an active Odoo service product enabled for Purchases.');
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

async function findInvoiceForPayment(db, client, customer, payment) {
  if (payment.invoiceId) {
    const link = await readLink(db, 'invoice', payment.invoiceId);
    if (link.invoiceId) return Number(link.invoiceId);
  }
  if (!payment.packageId) return null;

  const packageLink = await readLink(db, 'package', payment.packageId);
  if (packageLink.packageInvoiceId) return Number(packageLink.packageInvoiceId);
  const docs = await getDocumentList(db);
  const invoice = docs
    .filter(item => item.invoiceData
      && String(item.invoiceData.customerId || '') === String(customer.id)
      && (item.invoiceData.packageIds || []).some(id => String(id) === String(payment.packageId)))
    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))[0];
  if (!invoice) return null;
  const link = await readLink(db, 'invoice', invoice.id);
  return Number(link.invoiceId) || null;
}

async function reconcilePayment(client, moveId, paymentId) {
  const moveRows = await client.call('account.move', 'read', {
    ids: [moveId],
    fields: ['state', 'amount_residual', 'partner_id']
  });
  const move = moveRows?.[0];
  if (!move || move.state !== 'posted') throw new Error('Linked Odoo accounting entry is not posted.');
  if (safeNumber(move.amount_residual, 'Odoo outstanding balance') <= 0) {
    throw new Error('Linked Odoo accounting entry has no outstanding balance.');
  }

  const paymentRows = await client.call('account.payment', 'read', {
    ids: [paymentId],
    fields: ['state', 'move_id']
  });
  const payment = paymentRows?.[0];
  if (!payment || !['paid', 'reconciled', 'in_process'].includes(payment.state)) {
    throw new Error('Odoo payment was not posted successfully.');
  }
  const paymentMoveId = idValue(payment.move_id);
  if (!paymentMoveId) throw new Error('Odoo payment has no accounting move to reconcile.');

  const [moveLines, paymentLines] = await Promise.all([
    client.call('account.move.line', 'search_read', {
      domain: [['move_id', '=', moveId], ['display_type', '=', 'payment_term'], ['reconciled', '=', false]],
      fields: ['id', 'account_id', 'amount_residual'],
      limit: 50
    }),
    client.call('account.move.line', 'search_read', {
      domain: [['move_id', '=', paymentMoveId], ['display_type', '=', 'payment_term'], ['reconciled', '=', false]],
      fields: ['id', 'account_id', 'amount_residual'],
      limit: 50
    })
  ]);
  if (!paymentLines.length || !moveLines.length) {
    throw new Error('Could not find unreconciled Odoo receivable/payable lines.');
  }
  const paymentAccountIds = new Set(paymentLines.map(line => idValue(line.account_id)));
  const moveAccountIds = new Set(moveLines.map(line => idValue(line.account_id)));
  const lineIds = [
    ...moveLines.filter(line => paymentAccountIds.has(idValue(line.account_id))).map(line => Number(line.id)),
    ...paymentLines.filter(line => moveAccountIds.has(idValue(line.account_id))).map(line => Number(line.id))
  ];
  const uniqueLineIds = [...new Set(lineIds)];
  if (uniqueLineIds.length < 2) throw new Error('Could not match Odoo receivable/payable accounts for reconciliation.');
  await client.call('account.move.line', 'reconcile', { ids: uniqueLineIds });
}

async function syncPaymentRecord(db, client, settings, {
  ownerId,
  paymentId,
  owner,
  payment,
  partnerKind,
  direction,
  moveId
}) {
  const amount = safeNumber(payment.amount, 'Payment amount');
  if (!amount) throw new Error('Payment amount must be greater than zero.');
  const paymentHash = hash({
    ownerId,
    amount,
    date: payment.date || '',
    method: payment.method || '',
    reference: payment.reference || '',
    notes: payment.notes || '',
    packageId: payment.packageId || '',
    invoiceId: payment.invoiceId || '',
    direction,
    moveId: moveId || ''
  });
  const link = await readLink(db, 'payment', paymentId);
  if (link.paymentId) {
    if (link.hash !== paymentHash) {
      throw new Error('This Odoo payment is already posted. Correct it in Odoo instead of editing the Builder payment.');
    }
    return { paymentId: link.paymentId, moveId: link.moveId || null, alreadySynced: true };
  }

  const journalId = Number(settings.paymentJournals?.[payment.method]) || 0;
  if (!journalId) {
    return { skipped: true, reason: `No Odoo journal is mapped for ${payment.method || 'this'} payments.` };
  }
  const journal = await assertBdtJournal(client, journalId);
  if (!['cash', 'bank'].includes(journal.type)) {
    throw new Error(`"${journal.name}" must be a Cash or Bank journal for payments.`);
  }
  const methodLineId = idValue(journal[`${direction}_payment_method_line_ids`]?.[0]);
  if (!methodLineId) {
    throw new Error(`Odoo journal "${journal.name}" has no ${direction} payment method configured.`);
  }
  const partnerId = await ensurePartner(db, client, owner, partnerKind, ownerId);
  if (moveId) {
    const moveRows = await client.call('account.move', 'read', {
      ids: [moveId],
      fields: ['state', 'amount_residual', 'partner_id']
    });
    const move = moveRows?.[0];
    if (!move || move.state !== 'posted') throw new Error('Linked Odoo invoice/bill is not posted.');
    if (idValue(move.partner_id) !== partnerId) throw new Error('Payment partner does not match the Odoo invoice/bill partner.');
    if (amount > safeNumber(move.amount_residual, 'Odoo outstanding balance') + 0.01) {
      throw new Error('Payment is greater than the outstanding Odoo balance.');
    }
  } else if (payment.packageId || payment.invoiceId) {
    return {
      skipped: true,
      reason: 'No linked Odoo invoice/bill exists for this payment; sync the Builder financial records first.'
    };
  }

  const marker = `UmrahBuilder payment ${String(paymentId).slice(0, 100)}`;
  const existing = await client.call('account.payment', 'search_read', {
    domain: [['memo', '=', marker]],
    fields: ['id', 'state', 'amount', 'partner_id', 'payment_type'],
    limit: 1
  });
  let odooPaymentId;
  if (existing.length) {
    odooPaymentId = Number(existing[0].id);
    if (Math.abs(Number(existing[0].amount) - amount) > 0.01
      || idValue(existing[0].partner_id) !== partnerId
      || existing[0].payment_type !== direction) {
      throw new Error('A different Odoo payment uses this integration reference. Review it in Odoo before retrying.');
    }
    if (!['paid', 'reconciled', 'in_process'].includes(existing[0].state)) {
      await client.call('account.payment', 'action_post', { ids: [odooPaymentId] });
    }
  } else {
    odooPaymentId = Number(await client.call('account.payment', 'create', {
      vals_list: [{
        payment_type: direction === 'inbound' ? 'inbound' : 'outbound',
        partner_type: partnerKind === 'customer' ? 'customer' : 'supplier',
        partner_id: partnerId,
        amount,
        date: payment.date || dhakaDate(),
        journal_id: journalId,
        payment_method_line_id: methodLineId,
        memo: marker
      }]
    }));
    if (!Number.isInteger(odooPaymentId) || odooPaymentId <= 0) throw new Error('Odoo did not return a payment ID.');
    await client.call('account.payment', 'action_post', { ids: [odooPaymentId] });
  }

  if (moveId) await reconcilePayment(client, moveId, odooPaymentId);
  await writeLink(db, 'payment', paymentId, {
    paymentId: odooPaymentId,
    moveId: moveId || null,
    hash: paymentHash,
    direction
  });
  if (partnerKind === 'vendor') {
    const vendorLink = await readLink(db, 'partner_vendor', ownerId);
    await writeLink(db, 'partner_vendor', ownerId, {
      vendorPaymentIds: [...new Set([...(vendorLink.vendorPaymentIds || []), odooPaymentId])]
    });
  }
  return { paymentId: odooPaymentId, moveId: moveId || null, alreadySynced: false };
}

function packageComponentCost(item, category, pkg) {
  if (item.vendorTotal !== undefined && item.vendorTotal !== null) {
    return safeNumber(item.vendorTotal, `${category} vendor cost`);
  }
  const adults = Number(pkg.paxAdult || 0);
  const children = Number(pkg.paxChild || 0);
  const infants = Number(pkg.paxInfant || 0);
  if (category === 'transport') {
    return safeNumber(Number(item.vendorCost !== undefined ? item.vendorCost : item.price || 0)
      * Math.max(1, Number(item.currentMultiplier) || 1), 'Transport vendor cost');
  }
  if (category === 'flight') {
    return safeNumber(item.vendorCost || item.cost || 0, 'Flight vendor cost');
  }
  if (category === 'visa') {
    return safeNumber(
      Number(item.costAdult || item.vendorCostAdult || 0) * adults
      + Number(item.costChild || item.vendorCostChild || 0) * children
      + Number(item.costInfant || item.vendorCostInfant || 0) * infants,
      'Visa vendor cost'
    );
  }
  if (category === 'service') {
    const pax = adults + children;
    return safeNumber(Number(item.price || item.vendorCost || 0) * (item.priceType === 'per_group' ? 1 : pax), 'Service vendor cost');
  }
  if (category === 'ziyarah') {
    return safeNumber(Number(item.price || item.vendorCost || 0) * Number(item.cars || 1), 'Ziyarah vendor cost');
  }
  return 0;
}

async function getPackageVendorBillAllocations(db, pkg) {
  const allocations = new Map();
  const add = (vendorId, category, label, amount) => {
    const value = safeNumber(amount, `${category} vendor cost`);
    if (!value) return;
    if (!vendorId) throw new Error(`${category} cost "${label}" has no vendor assigned in Builder.`);
    const key = String(vendorId);
    if (!allocations.has(key)) allocations.set(key, []);
    allocations.get(key).push({ category, label: String(label || category).slice(0, 180), amount: value });
  };

  const hotelItems = [
    ...(pkg.makkahHotels || []).map(item => ({ ...item, city: 'Makkah' })),
    ...(pkg.madinahHotels || []).map(item => ({ ...item, city: 'Madinah' }))
  ];
  const hotelCost = safeNumber(pkg.vendorHotelCost || 0, 'Hotel vendor cost');
  if (hotelCost > 0) {
    const hotelRows = [];
    for (const hotel of hotelItems) {
      const masterCollection = hotel.city === 'Makkah' ? 'makkahHotels' : 'madinahHotels';
      const masterSnapshot = hotel.hotelId
        ? await db.collection(masterCollection).doc(String(hotel.hotelId)).get()
        : null;
      const master = masterSnapshot?.exists ? masterSnapshot.data() : {};
      const vendorId = hotel.vendorId || master.vendorId || '';
      let weight = 0;
      for (const room of hotel.rooms || []) {
        const roomRate = Number(room.manualVendorRate || room.vendorRate
          || master[String(room.type || '').toLowerCase()] || 0);
        const pax = Number(room.adults || 0) + Number(room.children || 0);
        weight += (roomRate + Number(room.vendorMealRate || 0) * pax) * Number(room.nights || 0);
      }
      hotelRows.push({
        vendorId,
        label: `${hotel.city} · ${hotel.name || master.name || 'Hotel'}`,
        weight
      });
    }
    if (!hotelRows.length || hotelRows.some(row => !row.vendorId)) {
      throw new Error(`Package ${pkg.refNo || pkg.id} has hotel costs without complete vendor assignments.`);
    }
    const totalWeight = hotelRows.reduce((sum, row) => sum + row.weight, 0);
    if (!totalWeight && new Set(hotelRows.map(row => String(row.vendorId))).size > 1) {
      throw new Error(`Package ${pkg.refNo || pkg.id} hotel costs cannot be split across vendors from the saved rates.`);
    }
    hotelRows.forEach(row => {
      const amount = totalWeight
        ? hotelCost * row.weight / totalWeight
        : hotelCost / hotelRows.length;
      add(row.vendorId, 'Hotel', row.label, amount);
    });
  }

  const categories = [
    { key: 'flight', items: pkg.flights || [], total: pkg.vendorFlightCost || 0 },
    { key: 'transport', items: pkg.transports || [], total: pkg.vendorTransportCost || 0 },
    { key: 'visa', items: pkg.visas || [], total: pkg.vendorVisaCost || 0 },
    { key: 'service', items: pkg.services || [], total: pkg.vendorServiceCost || 0 },
    { key: 'ziyarah', items: pkg.ziyarahTransport || [], total: pkg.vendorZiyarahCost || 0 }
  ];
  for (const category of categories) {
    const total = safeNumber(category.total, `${category.key} vendor cost`);
    if (!total) continue;
    const rows = category.items.map(item => ({
      vendorId: item.vendorId || '',
      label: item.name || item.title || item.route || item.airline || category.key,
      weight: packageComponentCost(item, category.key, pkg)
    }));
    if (!rows.length || rows.some(row => !row.vendorId)) {
      throw new Error(`Package ${pkg.refNo || pkg.id} has ${category.key} costs without complete vendor assignments.`);
    }
    const totalWeight = rows.reduce((sum, row) => sum + row.weight, 0);
    if (!totalWeight && new Set(rows.map(row => String(row.vendorId))).size > 1) {
      throw new Error(`Package ${pkg.refNo || pkg.id} ${category.key} costs cannot be split across vendors.`);
    }
    rows.forEach(row => {
      const amount = totalWeight ? total * row.weight / totalWeight : total / rows.length;
      add(row.vendorId, category.key, row.label, amount);
    });
  }
  return allocations;
}

async function storeVendorBillLinks(db, packageId, vendorId, billId, billHash, partnerId) {
  const sourceId = `${packageId}-${vendorId}`;
  await writeLink(db, 'vendorBill', sourceId, {
    billId,
    hash: billHash,
    packageId: String(packageId),
    vendorId: String(vendorId),
    partnerId
  });
  const packageLink = await readLink(db, 'package', packageId);
  await writeLink(db, 'package', packageId, {
    vendorBillIds: [...new Set([...(packageLink.vendorBillIds || []), billId])]
  });
  const vendorLink = await readLink(db, 'partner_vendor', vendorId);
  await writeLink(db, 'partner_vendor', vendorId, {
    vendorBillIds: [...new Set([...(vendorLink.vendorBillIds || []), billId])],
    partnerId
  });
}

async function syncVendorBillRecord(db, client, settings, packageId, vendorId) {
  const packageSnapshot = await db.collection('packages').doc(String(packageId)).get();
  if (!packageSnapshot.exists) throw new Error('Package record was not found.');
  const pkg = packageSnapshot.data();
  if (!CONFIRMED_PACKAGE_STATUSES.includes(pkg.status)) {
    return { skipped: true, reason: 'Vendor bills are created only for confirmed packages.' };
  }
  const allocations = await getPackageVendorBillAllocations(db, pkg);
  const rows = allocations.get(String(vendorId)) || [];
  if (!rows.length) return { skipped: true, reason: 'No assigned vendor costs were found for this package/vendor.' };
  const vendorSnapshot = await db.collection('vendors').doc(String(vendorId)).get();
  if (!vendorSnapshot.exists) throw new Error('Vendor record was not found.');
  const vendor = vendorSnapshot.data();
  const partnerId = await ensurePartner(db, client, vendor, 'vendor', vendorId);
  const journal = await assertPurchaseJournal(client, Number(settings.purchaseJournalId));
  const product = await assertExpenseProduct(client, Number(settings.expenseProductId));
  const total = safeNumber(rows.reduce((sum, row) => sum + row.amount, 0), 'Vendor bill total');
  if (total <= 0) return { skipped: true, reason: 'Vendor bill total is zero.' };

  const sourceId = `${packageId}-${vendorId}`;
  const marker = `UmrahBuilder vendor bill ${packageId} ${vendorId}`.slice(0, 200);
  const billHash = hash({
    packageId: String(packageId),
    vendorId: String(vendorId),
    journalId: journal.id,
    productId: product.id,
    rows,
    total
  });
  const link = await readLink(db, 'vendorBill', sourceId);
  if (link.billId) {
    if (link.hash !== billHash) {
      throw new Error('This Odoo vendor bill is already posted. Changes must be handled in Odoo with an adjustment.');
    }
    await storeVendorBillLinks(db, packageId, vendorId, link.billId, billHash, partnerId);
    return { billId: link.billId, alreadySynced: true };
  }

  const existing = await client.call('account.move', 'search_read', {
    domain: [['invoice_origin', '=', marker], ['move_type', '=', 'in_invoice']],
    fields: ['id', 'state'],
    limit: 1
  });
  if (existing.length && existing[0].state === 'posted') {
    const billId = Number(existing[0].id);
    await storeVendorBillLinks(db, packageId, vendorId, billId, billHash, partnerId);
    return { billId, alreadySynced: true };
  }
  if (existing.length && existing[0].state !== 'draft') {
    throw new Error('A matching Odoo vendor bill exists in a non-editable state. Review it in Odoo before retrying.');
  }

  const billValues = {
    move_type: 'in_invoice',
    partner_id: partnerId,
    journal_id: journal.id,
    invoice_date: String(pkg.checkIn || pkg.start || dhakaDate()).slice(0, 10),
    ref: String(pkg.refNo || packageId).slice(0, 200),
    invoice_origin: marker,
    invoice_line_ids: [
      ...(existing.length ? [[5, 0, 0]] : []),
      ...rows.map(row => [0, 0, {
        product_id: product.id,
        name: `${pkg.refNo || packageId} · ${row.category} · ${row.label}`.slice(0, 500),
        quantity: 1,
        price_unit: row.amount
      }])
    ]
  };
  const billId = existing.length
    ? Number(existing[0].id)
    : Number(await client.call('account.move', 'create', { vals_list: [billValues] }));
  if (!Number.isInteger(billId) || billId <= 0) throw new Error('Odoo did not return a vendor bill ID.');
  if (existing.length) await client.call('account.move', 'write', { ids: [billId], vals: billValues });
  const totals = await client.call('account.move', 'read', {
    ids: [billId],
    fields: ['amount_total', 'state', 'partner_id']
  });
  if (!totals?.[0]
    || Math.abs(Number(totals[0].amount_total) - total) > 0.02
    || idValue(totals[0].partner_id) !== partnerId) {
    throw new Error('Odoo vendor bill total or vendor differs from Builder. Check expense product taxes before posting.');
  }
  await client.call('account.move', 'action_post', { ids: [billId] });
  await storeVendorBillLinks(db, packageId, vendorId, billId, billHash, partnerId);
  return { billId, alreadySynced: false };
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
  return {
    baseUrl: ODOO_URL,
    productId: settings.productId || '',
    salesJournalId: settings.salesJournalId || '',
    expenseProductId: settings.expenseProductId || '',
    purchaseJournalId: settings.purchaseJournalId || '',
    paymentJournals: settings.paymentJournals || {},
    connected: Boolean(
      settings.productId &&
      settings.salesJournalId &&
      settings.expenseProductId &&
      settings.purchaseJournalId
    )
  };
};

exports.getLinkStatus = async (request, { db }) => {
  await requireRole(db, request, ['admin', 'accountant', 'staff']);
  const kind = String(request.data?.kind || '');
  const id = String(request.data?.id || '');
  const linkFields = {
    package: ['saleOrderId', 'crmLeadId', 'packageInvoiceId', 'vendorBillIds'],
    invoice: ['invoiceId'],
    payment: ['paymentId'],
    vendor: ['vendorBillIds', 'vendorPaymentIds'],
    refund: ['creditNoteId']
  };
  if (!id || !Object.prototype.hasOwnProperty.call(linkFields, kind)) {
    throw new Error('A valid Odoo record type and ID are required.');
  }
  const link = await readLink(db, kind === 'vendor' ? 'partner_vendor' : kind, id);
  return {
    linked: linkFields[kind].some(field =>
      field.endsWith('Ids') ? Array.isArray(link[field]) && link[field].length > 0 : Boolean(link[field])
    )
  };
};

exports.saveSettings = async (request, { db }) => {
  await requireRole(db, request, ['admin']);
  const data = request.data || {};
  const productId = Number(data.productId);
  const salesJournalId = Number(data.salesJournalId);
  const expenseProductId = Number(data.expenseProductId);
  const purchaseJournalId = Number(data.purchaseJournalId);
  if (!Number.isInteger(productId) || productId <= 0) throw new Error('Select an Odoo service product.');
  if (!Number.isInteger(salesJournalId) || salesJournalId <= 0) throw new Error('Select an Odoo sales journal.');
  if (!Number.isInteger(expenseProductId) || expenseProductId <= 0) throw new Error('Select an Odoo purchase expense product.');
  if (!Number.isInteger(purchaseJournalId) || purchaseJournalId <= 0) throw new Error('Select an Odoo Purchase journal.');
  const paymentJournals = {};
  for (const method of PAYMENT_METHODS) {
    const rawJournalId = data.paymentJournals?.[method];
    if (rawJournalId === undefined || rawJournalId === null || rawJournalId === '') continue;
    const journalId = Number(rawJournalId);
    if (!Number.isInteger(journalId) || journalId <= 0) {
      throw new Error(`Select a valid Odoo journal for ${method} payments.`);
    }
    paymentJournals[method] = journalId;
  }
  await db.collection('integrationSettings').doc('odoo').set({
    baseUrl: ODOO_URL,
    productId,
    salesJournalId,
    expenseProductId,
    purchaseJournalId,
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
      domain: [['active', '=', true], ['type', '=', 'service'], '|', ['sale_ok', '=', true], ['purchase_ok', '=', true]],
      fields: ['id', 'name', 'default_code', 'type', 'sale_ok', 'purchase_ok'],
      limit: 500,
      order: 'name'
    }),
    client.call('account.journal', 'search_read', {
      domain: [['type', 'in', ['sale', 'purchase', 'cash', 'bank']], ['active', '=', true]],
      fields: ['id', 'name', 'type', 'code', 'currency_id', 'company_id'],
      limit: 200,
      order: 'name'
    })
  ]);
  return {
    products: products.map(product => ({
      ...product,
      sale_ok: Boolean(product.sale_ok),
      purchase_ok: Boolean(product.purchase_ok)
    })),
    journals
  };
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

  if (pkg.status === 'Cancelled' && packageLink.packageInvoiceId) {
    return {
      crmLeadId,
      skipped: true,
      reason: 'The posted invoice was not changed. Sync the matching Builder refund to create an Odoo credit note.'
    };
  }
  if (!CONFIRMED_PACKAGE_STATUSES.includes(pkg.status)) return { crmLeadId };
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

exports.syncPayment = async (request, context) => {
  const { db } = context;
  await requireRole(db, request, ['admin', 'accountant']);
  const customerId = String(request.data?.customerId || '');
  const paymentId = String(request.data?.paymentId || '');
  if (!customerId || !paymentId) throw new Error('Customer ID and payment ID are required.');
  const snapshot = await db.collection('customers').doc(customerId).get();
  if (!snapshot.exists) throw new Error('Customer record was not found.');
  const customer = { ...snapshot.data(), id: customerId };
  const payment = (customer.payments || []).find(item => String(item.id) === paymentId);
  if (!payment) throw new Error('Customer payment was not found.');
  const settings = await readSettings(db);
  const client = clientFor({ ...settings, baseUrl: ODOO_URL }, context.apiKey);
  const moveId = await findInvoiceForPayment(db, client, customer, payment);
  return syncPaymentRecord(db, client, settings, {
    ownerId: customerId,
    paymentId,
    owner: customer,
    payment,
    partnerKind: 'customer',
    direction: 'inbound',
    moveId
  });
};

exports.syncPackageAdvance = async (request, context) => {
  const { db } = context;
  await requireRole(db, request, ['admin', 'accountant']);
  const packageId = String(request.data?.packageId || '');
  if (!packageId) throw new Error('Package ID is required.');
  const packageSnapshot = await db.collection('packages').doc(packageId).get();
  if (!packageSnapshot.exists) throw new Error('Package record was not found.');
  const pkg = packageSnapshot.data();
  const amount = safeNumber(pkg.advanceAmount || 0, 'Package advance');
  if (!amount) return { skipped: true, reason: 'No Builder-recorded package advance exists.' };
  const customerSnapshot = pkg.customerId
    ? await db.collection('customers').doc(String(pkg.customerId)).get()
    : null;
  const recordedPayment = customerSnapshot?.data()?.payments?.some(
    payment => String(payment.packageId) === packageId
  );
  if (recordedPayment) {
    return {
      skipped: true,
      reason: 'A customer payment is already recorded for this package and will sync using its saved date and method.'
    };
  }
  return {
    skipped: true,
    reason: 'The package advance has no explicit customer payment record with a receipt date and method. Add it as a customer payment; no Cash/Bank transaction was invented.'
  };
};

exports.syncVendorPayment = async (request, context) => {
  const { db } = context;
  await requireRole(db, request, ['admin', 'accountant']);
  const vendorId = String(request.data?.vendorId || '');
  const paymentId = String(request.data?.paymentId || '');
  if (!vendorId || !paymentId) throw new Error('Vendor ID and payment ID are required.');
  const snapshot = await db.collection('vendors').doc(vendorId).get();
  if (!snapshot.exists) throw new Error('Vendor record was not found.');
  const vendor = { ...snapshot.data(), id: vendorId };
  const payment = (vendor.payments || []).find(item => String(item.id) === paymentId);
  if (!payment) throw new Error('Vendor payment was not found.');
  const settings = await readSettings(db);
  const client = clientFor({ ...settings, baseUrl: ODOO_URL }, context.apiKey);
  let moveId = null;
  if (payment.packageId) {
    const bill = await readLink(db, 'vendorBill', `${payment.packageId}-${vendorId}`);
    moveId = Number(bill.billId) || null;
  }
  return syncPaymentRecord(db, client, settings, {
    ownerId: vendorId,
    paymentId,
    owner: vendor,
    payment,
    partnerKind: 'vendor',
    direction: 'outbound',
    moveId
  });
};

exports.syncVendorBill = async (request, context) => {
  const { db } = context;
  await requireRole(db, request, ['admin', 'accountant']);
  const packageId = String(request.data?.packageId || '');
  const vendorId = String(request.data?.vendorId || '');
  if (!packageId || !vendorId) throw new Error('Package ID and vendor ID are required.');
  const settings = await readSettings(db);
  const client = clientFor({ ...settings, baseUrl: ODOO_URL }, context.apiKey);
  return syncVendorBillRecord(db, client, settings, packageId, vendorId);
};

exports.syncPackageVendorBills = async (request, context) => {
  const { db } = context;
  await requireRole(db, request, ['admin', 'accountant']);
  const packageId = String(request.data?.packageId || '');
  if (!packageId) throw new Error('Package ID is required.');
  const packageSnapshot = await db.collection('packages').doc(packageId).get();
  if (!packageSnapshot.exists) throw new Error('Package record was not found.');
  const pkg = packageSnapshot.data();
  if (!CONFIRMED_PACKAGE_STATUSES.includes(pkg.status)) {
    return { skipped: true, reason: 'Vendor bills are created only for confirmed packages.' };
  }
  const allocations = await getPackageVendorBillAllocations(db, pkg);
  if (!allocations.size) {
    return { skipped: true, reason: 'No vendor-assigned package costs were found.' };
  }
  const settings = await readSettings(db);
  const client = clientFor({ ...settings, baseUrl: ODOO_URL }, context.apiKey);
  const results = [];
  for (const vendorId of allocations.keys()) {
    try {
      results.push({
        vendorId,
        ...(await syncVendorBillRecord(db, client, settings, packageId, vendorId))
      });
    } catch (error) {
      results.push({
        vendorId,
        error: String(error.message || 'Vendor bill sync failed.').slice(0, 500)
      });
    }
  }
  return { results };
};

exports.syncRefund = async (request, context) => {
  const { db } = context;
  await requireRole(db, request, ['admin', 'accountant']);
  const refundId = String(request.data?.refundId || '');
  if (!refundId) throw new Error('Refund ID is required.');
  const refundsSnapshot = await db.collection('settings').doc('refunds').get();
  const refunds = refundsSnapshot.data()?.value;
  const refund = Array.isArray(refunds)
    ? refunds.find(item => String(item.id) === refundId)
    : null;
  if (!refund) throw new Error('Refund record was not found.');
  const customerId = String(refund.customerId || '');
  if (!customerId) throw new Error('Refund has no linked customer.');
  const customerSnapshot = await db.collection('customers').doc(customerId).get();
  if (!customerSnapshot.exists) throw new Error('Refund customer was not found.');
  const customer = { ...customerSnapshot.data(), id: customerId };
  const settings = await readSettings(db);
  const client = clientFor({ ...settings, baseUrl: ODOO_URL }, context.apiKey);
  const partnerId = await ensurePartner(db, client, customer, 'customer', customerId);
  const product = await assertServiceProduct(client, Number(settings.productId));
  const journal = await assertSalesJournal(client, Number(settings.salesJournalId));
  const amount = safeNumber(refund.amount, 'Refund amount');
  if (!amount) throw new Error('Refund amount must be greater than zero.');
  const refundHash = hash({
    customerId,
    packageId: refund.packageId || '',
    amount,
    date: refund.date || '',
    reason: refund.reason || '',
    productId: product.id,
    journalId: journal.id
  });
  const link = await readLink(db, 'refund', refundId);
  let creditNoteId = Number(link.creditNoteId) || null;
  if (creditNoteId && link.hash !== refundHash) {
    throw new Error('This Odoo credit note is already posted. Correct it in Odoo instead of editing the Builder refund.');
  }
  const marker = `UmrahBuilder refund ${refundId}`;
  if (!creditNoteId) {
    const existing = await client.call('account.move', 'search_read', {
      domain: [['invoice_origin', '=', marker], ['move_type', '=', 'out_refund']],
      fields: ['id', 'state'],
      limit: 1
    });
    if (existing.length && existing[0].state === 'posted') {
      creditNoteId = Number(existing[0].id);
    } else if (existing.length && existing[0].state !== 'draft') {
      throw new Error('A matching Odoo credit note exists in a non-editable state. Review it in Odoo first.');
    } else {
      const values = {
        move_type: 'out_refund',
        partner_id: partnerId,
        journal_id: journal.id,
        invoice_date: String(refund.date || dhakaDate()).slice(0, 10),
        ref: String(refund.reason || refund.refNo || refundId).slice(0, 200),
        invoice_origin: marker,
        invoice_line_ids: [[0, 0, {
          product_id: product.id,
          name: `${refund.refNo || refund.packageName || 'Umrah'} refund · ${refund.reason || 'Refund'}`.slice(0, 500),
          quantity: 1,
          price_unit: amount
        }]]
      };
      creditNoteId = existing.length
        ? Number(existing[0].id)
        : Number(await client.call('account.move', 'create', { vals_list: [values] }));
      if (existing.length) await client.call('account.move', 'write', { ids: [creditNoteId], vals: values });
      if (!Number.isInteger(creditNoteId) || creditNoteId <= 0) throw new Error('Odoo did not return a credit note ID.');
      const totals = await client.call('account.move', 'read', {
        ids: [creditNoteId],
        fields: ['amount_total', 'partner_id']
      });
      if (!totals?.[0]
        || Math.abs(Number(totals[0].amount_total) - amount) > 0.02
        || idValue(totals[0].partner_id) !== partnerId) {
        throw new Error('Odoo calculated a different credit note total. Check product taxes before posting.');
      }
      await client.call('account.move', 'action_post', { ids: [creditNoteId] });
    }
  }
  const creditNoteRows = await client.call('account.move', 'read', {
    ids: [creditNoteId],
    fields: ['state', 'amount_total', 'partner_id']
  });
  if (!creditNoteRows?.[0]
    || creditNoteRows[0].state !== 'posted'
    || Math.abs(Number(creditNoteRows[0].amount_total) - amount) > 0.02
    || idValue(creditNoteRows[0].partner_id) !== partnerId) {
    throw new Error('Odoo credit note does not match the Builder refund. Review it before syncing the refund payment.');
  }
  await writeLink(db, 'refund', refundId, { creditNoteId, hash: refundHash, partnerId });

  const refundPayment = {
    id: `refund_${refundId}`,
    amount,
    date: refund.date || dhakaDate(),
    method: refund.method || 'Cash',
    reference: refund.reason || 'Customer refund',
    notes: refund.notes || '',
    packageId: ''
  };
  const paymentResult = await syncPaymentRecord(db, client, settings, {
    ownerId: customerId,
    paymentId: refundPayment.id,
    owner: customer,
    payment: refundPayment,
    partnerKind: 'customer',
    direction: 'outbound',
    moveId: creditNoteId
  });
  return { creditNoteId, ...paymentResult };
};

exports._private = {
  OdooError,
  PAYMENT_METHODS,
  idValue,
  safeNumber,
  linkDocId,
  clientFor
};
