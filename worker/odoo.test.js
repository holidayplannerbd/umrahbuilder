const test = require('node:test');
const assert = require('node:assert/strict');
const odoo = require('./odoo');
const { _private } = odoo;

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
    await assert.rejects(client.call('crm.lead', 'create', { vals: {} }), /Access denied/);
  } finally {
    global.fetch = originalFetch;
  }
});

test('amounts are rounded to the app currency precision and invalid values are rejected', () => {
  assert.equal(_private.PAYMENT_METHODS.length, 7);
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
  await assert.rejects(
    odoo.getLinkStatus(
      { auth: { uid: 'user-1' }, data: { kind: 'unknown', id: '100' } },
      { db }
    ),
    /valid Odoo record type/
  );
});
