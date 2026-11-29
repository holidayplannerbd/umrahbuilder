const test = require('node:test');
const assert = require('node:assert/strict');
const odoo = require('./odoo');
const { _private } = odoo;

function memoryDb(initial = {}) {
  return {
    records: initial,
    collection(name) {
      return {
        doc(id) {
          const key = String(id);
          return {
            async get() {
              const collection = initial[name] || {};
              const exists = Object.prototype.hasOwnProperty.call(collection, key);
              return { id: key, exists, data: () => collection[key] };
            },
            async set(value, options = {}) {
              if (!initial[name]) initial[name] = {};
              initial[name][key] = options.merge
                ? { ...(initial[name][key] || {}), ...value }
                : value;
            }
          };
        }
      };
    }
  };
}

test('Odoo JSON-2 client sends the API key only to the configured HTTPS host', async () => {
  const originalFetch = global.fetch;
  let captured;
  global.fetch = async (url, options) => {
    captured = { url, options };
    return new Response('3', { status: 200 });
  };

  try {
    const client = _private.clientFor(
      { baseUrl: 'https://holiday-planner.odoo.com/odoo' },
      'test-secret'
    );
    const result = await client.call('res.partner', 'search_count', { domain: [] });

    assert.equal(result, 3);
    assert.equal(captured.url, 'https://holiday-planner.odoo.com/json/2/res.partner/search_count');
    assert.equal(captured.options.headers.Authorization, 'bearer test-secret');
    assert.deepEqual(JSON.parse(captured.options.body), { domain: [] });
  } finally {
    global.fetch = originalFetch;
  }
});

test('Odoo create calls use the JSON-2 vals_list argument', async () => {
  const originalFetch = global.fetch;
  let capturedBody;
  global.fetch = async (url, options) => {
    capturedBody = JSON.parse(options.body);
    return new Response('77', { status: 200 });
  };

  try {
    const client = _private.clientFor({}, 'test-secret');
    await client.call('res.partner', 'create', { vals_list: [{ name: 'Test Vendor', supplier_rank: 1 }] });
    assert.deepEqual(capturedBody, { vals_list: [{ name: 'Test Vendor', supplier_rank: 1 }] });
  } finally {
    global.fetch = originalFetch;
  }
});

test('Odoo client rejects non-HTTPS and unexpected hosts', () => {
  assert.throws(
    () => _private.clientFor({ baseUrl: 'http://holiday-planner.odoo.com' }, 'key'),
    /must be https/
  );
  assert.throws(
    () => _private.clientFor({ baseUrl: 'https://attacker.example' }, 'key'),
    /must be https/
  );
});

test('Odoo request errors surface a bounded server message', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => new Response(
    JSON.stringify({ message: 'Access denied' }),
    { status: 403, headers: { 'Content-Type': 'application/json' } }
  );

  try {
    const client = _private.clientFor({}, 'test-secret');
    await assert.rejects(client.call('crm.lead', 'create', { vals_list: [{}] }), /Access denied/);
  } finally {
    global.fetch = originalFetch;
  }
});

test('amounts are rounded to the app currency precision and invalid values are rejected', () => {
  assert.equal(_private.idValue([42, 'Cash']), 42);
  assert.equal(_private.idValue(false), null);
  assert.equal(_private.safeNumber(12.345, 'Amount'), 12.35);
  assert.throws(() => _private.safeNumber(-1, 'Amount'), /non-negative/);
});

test('Odoo link status reports whether an app payment is already synced', async () => {
  const db = {
    collection(name) {
      return {
        doc(id) {
          return {
            async get() {
              if (name === 'userProfiles') return { data: () => ({ role: 'accountant' }) };
              if (name === 'integrationLinks' && id === 'payment_100') {
                return { exists: true, data: () => ({ paymentId: 55 }) };
              }
              if (name === 'integrationLinks' && id === 'package_pkg-1') {
                return { exists: true, data: () => ({ crmLeadId: 85 }) };
              }
              return { exists: false, data: () => ({}) };
            }
          };
        }
      };
    }
  };
  const result = await odoo.getLinkStatus(
    { auth: { uid: 'user-1' }, data: { kind: 'payment', id: '100' } },
    { db }
  );

  assert.deepEqual(result, { linked: true });
  assert.deepEqual(
    await odoo.getLinkStatus(
      { auth: { uid: 'user-1' }, data: { kind: 'package', id: 'pkg-1' } },
      { db }
    ),
    { linked: true }
  );
  await assert.rejects(
    odoo.getLinkStatus(
      { auth: { uid: 'user-1' }, data: { kind: 'unknown', id: '100' } },
      { db }
    ),
    /valid Odoo record type/
  );
});

test('Odoo settings clear legacy payment journals and expose only Sales mappings', async () => {
  const db = memoryDb({
    userProfiles: { 'user-1': { role: 'admin' } },
    integrationSettings: {
      odoo: {
        productId: 10,
        salesJournalId: 20,
        paymentJournals: { Cash: 30, 'Bank Transfer': 31 }
      }
    }
  });
  const request = {
    auth: { uid: 'user-1' },
    data: { productId: '10', salesJournalId: '20' }
  };

  let settings = await odoo.getSettings(request, { db });
  assert.equal(settings.connected, true);
  assert.equal(Object.prototype.hasOwnProperty.call(settings, 'paymentJournals'), false);
  assert.deepEqual(db.records.integrationSettings.odoo.paymentJournals, {});
  assert.deepEqual(await odoo.saveSettings(request, { db }), { saved: true });
  settings = await odoo.getSettings(request, { db });
  assert.equal(settings.connected, true);
  assert.equal(Object.prototype.hasOwnProperty.call(settings, 'paymentJournals'), false);
});

test('Odoo catalog returns Sales journals only', async () => {
  const db = memoryDb({
    userProfiles: { 'user-1': { role: 'admin' } }
  });
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (url, options) => {
    requests.push({ url, body: JSON.parse(options.body) });
    return new Response('[]', { status: 200 });
  };

  try {
    await odoo.getCatalog(
      { auth: { uid: 'user-1' } },
      { db, apiKey: 'test-secret' }
    );
    const journalRequest = requests.find(request => request.url.includes('/account.journal/search_read'));
    assert.deepEqual(journalRequest.body.domain, [['type', '=', 'sale'], ['active', '=', true]]);
  } finally {
    global.fetch = originalFetch;
  }
});

test('Lead sync creates an Odoo CRM lead and records its integration link', async () => {
  const db = memoryDb({
    userProfiles: { 'user-1': { role: 'admin' } },
    followups: {
      'lead-1': {
        name: 'Test Customer',
        phone: '+8801700000000',
        email: 'customer@example.com',
        subject: 'Umrah enquiry',
        status: 'new',
        source: 'Website',
        serviceInterest: 'Umrah',
        estimatedValue: 125000
      }
    }
  });
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (url, options) => {
    const method = url.split('/').pop();
    requests.push({ method, body: JSON.parse(options.body) });
    if (method === 'search_read') return new Response('[]', { status: 200 });
    if (method === 'create') return new Response('85', { status: 200 });
    throw new Error(`Unexpected Odoo method: ${method}`);
  };

  try {
    const result = await odoo.syncLead(
      { auth: { uid: 'user-1' }, data: { leadId: 'lead-1' } },
      { db, apiKey: 'test-secret' }
    );
    assert.deepEqual(result, { leadId: 85 });
    const createRequest = requests.find(request => request.method === 'create');
    assert.equal(createRequest.body.vals_list[0].contact_name, 'Test Customer');
    assert.match(createRequest.body.vals_list[0].description, /UmrahBuilder follow-up lead-1/);
    assert.equal(db.records.integrationLinks['lead_lead-1'].leadId, 85);
  } finally {
    global.fetch = originalFetch;
  }
});

test('Draft package sync creates a detailed CRM lead without requiring Sales Orders', async () => {
  const db = memoryDb({
    userProfiles: { 'user-1': { role: 'admin' } },
    packages: {
      'pkg-1': {
        name: 'Umrah 14 Days',
        refNo: 'UB-1001',
        status: 'Draft',
        customerName: 'Test Customer',
        customerPhone: '+8801700000000',
        customerEmail: 'customer@example.com',
        grandTotal: 125000,
        paxAdult: 2,
        makkahHotels: [{
          name: 'Makkah Hotel',
          rooms: [{ type: 'double', adults: 2, nights: 5 }]
        }],
        transports: [{ vehicle: 'Hiace', from: 'Jeddah', to: 'Makkah' }]
      }
    }
  });
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (url, options) => {
    const parts = new URL(url).pathname.split('/');
    const model = parts[parts.length - 2];
    const method = parts[parts.length - 1];
    const body = JSON.parse(options.body);
    requests.push({ model, method, body });
    if (method === 'search_read') return new Response('[]', { status: 200 });
    if (method === 'create') {
      return new Response(model === 'res.partner' ? '100' : '101', { status: 200 });
    }
    throw new Error(`Unexpected Odoo call: ${model}.${method}`);
  };

  try {
    const result = await odoo.syncPackage(
      { auth: { uid: 'user-1' }, data: { packageId: 'pkg-1' } },
      { db, apiKey: 'test-secret' }
    );
    const lead = requests.find(request => request.model === 'crm.lead' && request.method === 'create')
      .body.vals_list[0];
    assert.deepEqual(result, { crmLeadId: 101 });
    assert.equal(lead.name, 'Umrah Package Request - Test Customer');
    assert.equal(lead.expected_revenue, 125000);
    assert.match(lead.description, /Makkah Hotel/);
    assert.match(lead.description, /Jeddah/);
    assert.equal(requests.some(request => request.model === 'sale.order'), false);
    assert.equal(requests.some(request => request.model === 'account.move'), false);
    assert.equal(db.records.integrationLinks['package_pkg-1'].crmLeadId, 101);
  } finally {
    global.fetch = originalFetch;
  }
});

test('Confirmed package sync posts one customer invoice and is idempotent', async () => {
  const db = memoryDb({
    userProfiles: { 'user-1': { role: 'admin' } },
    integrationSettings: {
      odoo: { productId: 10, salesJournalId: 20 }
    },
    customers: {
      'customer-1': {
        customerName: 'Test Customer',
        phone: '+8801700000000',
        email: 'customer@example.com'
      }
    },
    packages: {
      'pkg-1': {
        name: 'Umrah 14 Days',
        refNo: 'UB-1001',
        status: 'Confirmed',
        customerId: 'customer-1',
        customerName: 'Test Customer',
        grandTotal: 50000,
        paxAdult: 2,
        checkIn: '2027-01-10',
        checkOut: '2027-01-24'
      }
    }
  });
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (url, options) => {
    const parts = new URL(url).pathname.split('/');
    const model = parts[parts.length - 2];
    const method = parts[parts.length - 1];
    const body = JSON.parse(options.body);
    requests.push({ model, method, body });
    if (method === 'search_read') return new Response('[]', { status: 200 });
    if (method === 'create') {
      const ids = { 'res.partner': 100, 'crm.lead': 101, 'account.move': 102 };
      return new Response(String(ids[model]), { status: 200 });
    }
    if (method === 'write' || method === 'action_post') return new Response('true', { status: 200 });
    if (method === 'read') {
      const values = {
        'account.journal': [{ id: 20, name: 'Sales', type: 'sale', currency_id: [30, 'BDT'], company_id: [1, 'Company'] }],
        'res.currency': [{ id: 30, name: 'BDT' }],
        'product.product': [{ id: 10, name: 'Umrah Package', type: 'service', sale_ok: true, active: true }],
        'account.move': [{ id: 102, amount_total: 50000, state: 'draft' }]
      };
      return new Response(JSON.stringify(values[model] || []), { status: 200 });
    }
    throw new Error(`Unexpected Odoo call: ${model}.${method}`);
  };

  try {
    const result = await odoo.syncPackage(
      { auth: { uid: 'user-1' }, data: { packageId: 'pkg-1' } },
      { db, apiKey: 'test-secret' }
    );
    const invoice = requests.find(request => request.model === 'account.move' && request.method === 'create')
      .body.vals_list[0];
    assert.deepEqual(result, { crmLeadId: 101, invoiceId: 102, invoiceAlreadySynced: false });
    assert.equal(invoice.move_type, 'out_invoice');
    assert.equal(invoice.partner_id, 100);
    assert.equal(invoice.journal_id, 20);
    assert.equal(invoice.invoice_line_ids[0][2].price_unit, 50000);
    assert.equal(requests.filter(request => request.model === 'account.move' && request.method === 'action_post').length, 1);
    assert.equal(requests.some(request => request.model === 'sale.order'), false);
    assert.equal(db.records.integrationLinks['package_pkg-1'].packageInvoiceId, 102);

    const repeatedResult = await odoo.syncPackage(
      { auth: { uid: 'user-1' }, data: { packageId: 'pkg-1' } },
      { db, apiKey: 'test-secret' }
    );
    assert.deepEqual(repeatedResult, { crmLeadId: 101, invoiceId: 102, invoiceAlreadySynced: true });
    assert.equal(requests.filter(request => request.model === 'account.move' && request.method === 'create').length, 1);
    assert.equal(requests.filter(request => request.model === 'account.move' && request.method === 'action_post').length, 1);
  } finally {
    global.fetch = originalFetch;
  }
});

test('Package with a legacy Odoo Sales Order is blocked from creating a duplicate invoice', async () => {
  const db = memoryDb({
    userProfiles: { 'user-1': { role: 'admin' } },
    packages: { 'pkg-1': { status: 'Confirmed', grandTotal: 50000 } },
    integrationLinks: {
      'package_pkg-1': { saleOrderId: 55 }
    }
  });
  const originalFetch = global.fetch;
  global.fetch = async () => {
    throw new Error('Odoo should not be called for a legacy linked order');
  };

  try {
    await assert.rejects(
      odoo.syncPackage(
        { auth: { uid: 'user-1' }, data: { packageId: 'pkg-1' } },
        { db, apiKey: 'test-secret' }
      ),
      /linked legacy Odoo Sales Order/
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test('Vendor sync creates an Odoo supplier contact with its contact details', async () => {
  const db = memoryDb({
    userProfiles: { 'user-1': { role: 'admin' } },
    vendors: {
      '42': {
        name: 'Makkah Hotel Partner',
        type: 'hotel',
        contact: 'Vendor Contact',
        phone: '+8801700000000',
        email: 'vendor@example.com',
        address: 'Dhaka',
        notes: 'Preferred hotel supplier'
      }
    }
  });
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (url, options) => {
    const method = url.split('/').pop();
    const body = JSON.parse(options.body);
    requests.push({ method, body });
    if (method === 'search_read') return new Response('[]', { status: 200 });
    if (method === 'create') return new Response('77', { status: 200 });
    throw new Error(`Unexpected Odoo method: ${method}`);
  };

  try {
    const result = await odoo.syncVendor(
      { auth: { uid: 'user-1' }, data: { vendorId: '42' } },
      { db, apiKey: 'test-secret' }
    );
    const values = requests.find(request => request.method === 'create').body.vals_list[0];

    assert.deepEqual(result, { partnerId: 77 });
    assert.equal(values.name, 'Makkah Hotel Partner');
    assert.equal(values.is_company, true);
    assert.equal(values.supplier_rank, 1);
    assert.equal(values.phone, '+8801700000000');
    assert.equal(values.email, 'vendor@example.com');
    assert.equal(values.street, 'Dhaka');
    assert.match(values.comment, /Contact person: Vendor Contact/);
    assert.match(values.comment, /Vendor type: hotel/);
    assert.equal(db.records.integrationLinks.partner_vendor_42.partnerId, 77);
  } finally {
    global.fetch = originalFetch;
  }
});

test('Existing customer bulk sync creates customer contacts and is idempotent', async () => {
  const db = memoryDb({
    userProfiles: { 'user-1': { role: 'admin' } }
  });
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (url, options) => {
    const method = url.split('/').pop();
    const body = JSON.parse(options.body);
    requests.push({ method, body });
    if (method === 'search_read') return new Response('[]', { status: 200 });
    if (method === 'create') return new Response(String(300 + requests.length), { status: 200 });
    if (method === 'write') return new Response('true', { status: 200 });
    throw new Error(`Unexpected Odoo method: ${method}`);
  };
  const data = {
    customers: [
      { id: '21', customerName: 'Customer One', phone: '+8801800000021', passport: 'P0021' },
      { id: '22', customerName: 'Customer Two', email: 'two@example.com' }
    ]
  };

  try {
    const result = await odoo.syncAllCustomers(
      { auth: { uid: 'user-1' }, data },
      { db, apiKey: 'test-secret' }
    );
    const second = await odoo.syncAllCustomers(
      { auth: { uid: 'user-1' }, data },
      { db, apiKey: 'test-secret' }
    );

    assert.equal(result.total, 2);
    assert.equal(result.synced, 2);
    assert.equal(result.skipped, 0);
    assert.equal(second.synced, 2);
    assert.equal(requests.filter(request => request.method === 'create').length, 2);
    assert.equal(requests.filter(request => request.method === 'write').length, 2);
    assert.equal(db.records.integrationLinks.partner_customer_21.partnerId, 302);
    assert.equal(db.records.integrationLinks.partner_customer_22.partnerId, 304);
  } finally {
    global.fetch = originalFetch;
  }
});

test('Existing vendor bulk sync creates each named vendor as an Odoo supplier', async () => {
  const db = memoryDb({
    userProfiles: { 'user-1': { role: 'admin' } },
    vendors: {
      '42': { name: 'Makkah Hotel', phone: '+8801700000000' },
      '43': { name: 'Dhaka Transport', type: 'transport', email: 'transport@example.com' },
      '44': { name: '' }
    }
  });
  db.collection = ((originalCollection) => function (name) {
    const collection = originalCollection.call(db, name);
    if (name !== 'vendors') return collection;
    return {
      ...collection,
      async list() {
        return Object.entries(db.records.vendors).map(([id, vendor]) => ({
          id,
          exists: true,
          data: () => vendor
        }));
      }
    };
  })(db.collection);
  const originalFetch = global.fetch;
  let createCount = 0;
  global.fetch = async (url, options) => {
    const method = url.split('/').pop();
    if (method === 'search_read') return new Response('[]', { status: 200 });
    if (method === 'create') {
      createCount++;
      return new Response(String(100 + createCount), { status: 200 });
    }
    throw new Error(`Unexpected Odoo method: ${method}`);
  };

  try {
    const result = await odoo.syncAllVendors(
      { auth: { uid: 'user-1' }, data: {} },
      { db, apiKey: 'test-secret' }
    );
    assert.equal(result.total, 3);
    assert.equal(result.synced, 2);
    assert.equal(result.skipped, 1);
    assert.equal(db.records.integrationLinks.partner_vendor_42.partnerId, 101);
    assert.equal(db.records.integrationLinks.partner_vendor_43.partnerId, 102);
  } finally {
    global.fetch = originalFetch;
  }
});

test('Existing vendor bulk sync accepts the live app vendor list', async () => {
  const db = memoryDb({
    userProfiles: { 'user-1': { role: 'admin' } }
  });
  const originalFetch = global.fetch;
  let createCount = 0;
  global.fetch = async (url, options) => {
    const method = url.split('/').pop();
    if (method === 'search_read') return new Response('[]', { status: 200 });
    if (method === 'create') {
      createCount++;
      return new Response(String(200 + createCount), { status: 200 });
    }
    throw new Error(`Unexpected Odoo method: ${method}`);
  };

  try {
    const result = await odoo.syncAllVendors(
      {
        auth: { uid: 'user-1' },
        data: {
          vendors: [
            { id: '51', name: 'Live Vendor A', phone: '+8801700000051' },
            { id: '52', name: 'Live Vendor B', email: 'vendorb@example.com' }
          ]
        }
      },
      { db, apiKey: 'test-secret' }
    );
    assert.equal(result.total, 2);
    assert.equal(result.synced, 2);
    assert.equal(db.records.integrationLinks.partner_vendor_51.partnerId, 201);
    assert.equal(db.records.integrationLinks.partner_vendor_52.partnerId, 202);
  } finally {
    global.fetch = originalFetch;
  }
});

test('Customer sync carries passport, nationality, and national ID into Odoo contact notes', async () => {
  const db = memoryDb({
    userProfiles: { 'user-1': { role: 'admin' } },
    customers: {
      '21': {
        customerName: 'Test Customer',
        phone: '+8801800000000',
        passport: 'P1234567',
        nationality: 'Bangladeshi',
        nid: '1234567890'
      }
    }
  });
  const originalFetch = global.fetch;
  let createdValues;
  global.fetch = async (url, options) => {
    const method = url.split('/').pop();
    if (method === 'search_read') return new Response('[]', { status: 200 });
    if (method === 'create') {
      createdValues = JSON.parse(options.body).vals_list[0];
      return new Response('78', { status: 200 });
    }
    throw new Error(`Unexpected Odoo method: ${method}`);
  };

  try {
    await odoo.syncContact(
      { auth: { uid: 'user-1' }, data: { customerId: '21' } },
      { db, apiKey: 'test-secret' }
    );
    assert.equal(createdValues.customer_rank, 1);
    assert.match(createdValues.comment, /Passport: P1234567/);
    assert.match(createdValues.comment, /Nationality: Bangladeshi/);
    assert.match(createdValues.comment, /National ID: 1234567890/);
  } finally {
    global.fetch = originalFetch;
  }
});

test('Odoo customer payment sync is disabled', () => {
  assert.equal(odoo.syncPayment, undefined);
});
