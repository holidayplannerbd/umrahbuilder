import odoo from './odoo.js';

const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let cachedKeys = null;
let cachedKeysUntil = 0;

const routes = {
  getOdooSettings: odoo.getSettings,
  getOdooLinkStatus: odoo.getLinkStatus,
  saveOdooSettings: odoo.saveSettings,
  testOdooConnection: odoo.testConnection,
  getOdooCatalog: odoo.getCatalog,
  syncOdooContact: odoo.syncContact,
  syncAllOdooCustomers: odoo.syncAllCustomers,
  syncOdooVendor: odoo.syncVendor,
  syncAllOdooVendors: odoo.syncAllVendors,
  syncOdooLead: odoo.syncLead,
  syncOdooPackage: odoo.syncPackage,
  syncOdooInvoice: odoo.syncInvoice,
  syncOdooPayment: odoo.syncPayment,
  syncOdooPackageAdvance: odoo.syncPackageAdvance,
  syncOdooVendorBill: odoo.syncVendorBill,
  syncOdooPackageVendorBills: odoo.syncPackageVendorBills,
  syncOdooVendorPayment: odoo.syncVendorPayment,
  syncOdooRefund: odoo.syncRefund
};

function decodeBase64Url(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - base64.length % 4) % 4);
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
}

function decodeJwtPart(value) {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value)));
}

async function getFirebaseKeys() {
  if (cachedKeys && cachedKeysUntil > Date.now()) return cachedKeys;

  const response = await fetch(JWKS_URL);
  if (!response.ok) throw new Error('Could not validate Firebase sign-in.');
  const data = await response.json();
  const maxAge = Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1] || 3600);
  cachedKeys = data.keys || [];
  cachedKeysUntil = Date.now() + maxAge * 1000;
  return cachedKeys;
}

async function verifyFirebaseToken(token, projectId) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new odoo._private.OdooError('unauthenticated', 'Invalid Firebase sign-in token.');

  const header = decodeJwtPart(parts[0]);
  const claims = decodeJwtPart(parts[1]);
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = Number(claims.exp);
  const issuedAt = Number(claims.iat);
  if (header.alg !== 'RS256'
    || !header.kid
    || claims.aud !== projectId
    || claims.iss !== `https://securetoken.google.com/${projectId}`
    || !claims.sub
    || !Number.isFinite(expiresAt)
    || expiresAt <= now
    || !Number.isFinite(issuedAt)
    || issuedAt > now + 300) {
    throw new odoo._private.OdooError('unauthenticated', 'Invalid or expired Firebase sign-in token.');
  }

  const key = (await getFirebaseKeys()).find(item => item.kid === header.kid);
  if (!key) throw new odoo._private.OdooError('unauthenticated', 'Firebase signing key was not found.');
  const publicKey = await crypto.subtle.importKey(
    'jwk',
    key,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    publicKey,
    decodeBase64Url(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  );
  if (!valid) throw new odoo._private.OdooError('unauthenticated', 'Invalid Firebase sign-in token.');
  return claims.sub;
}

function decodeFirestoreValue(value) {
  if (Object.prototype.hasOwnProperty.call(value, 'stringValue')) return value.stringValue;
  if (Object.prototype.hasOwnProperty.call(value, 'integerValue')) return Number(value.integerValue);
  if (Object.prototype.hasOwnProperty.call(value, 'doubleValue')) return Number(value.doubleValue);
  if (Object.prototype.hasOwnProperty.call(value, 'booleanValue')) return value.booleanValue;
  if (Object.prototype.hasOwnProperty.call(value, 'nullValue')) return null;
  if (Object.prototype.hasOwnProperty.call(value, 'timestampValue')) return value.timestampValue;
  if (Object.prototype.hasOwnProperty.call(value, 'arrayValue')) {
    return (value.arrayValue.values || []).map(decodeFirestoreValue);
  }
  if (Object.prototype.hasOwnProperty.call(value, 'mapValue')) {
    return decodeFirestoreFields(value.mapValue.fields || {});
  }
  return null;
}

function decodeFirestoreFields(fields) {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [key, decodeFirestoreValue(value)])
  );
}

function createDb(env, idToken) {
  return {
    collection(name) {
      return {
        async list() {
          if (name === 'integrationSettings' || name === 'integrationLinks') {
            return [];
          }
          const records = [];
          let pageToken = '';
          do {
            const url = new URL(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/databases/(default)/documents/${encodeURIComponent(name)}`);
            url.searchParams.set('pageSize', '300');
            if (pageToken) url.searchParams.set('pageToken', pageToken);
            const response = await fetch(url.toString(), {
              headers: { Authorization: `Bearer ${idToken}` }
            });
            if (!response.ok) {
              throw new Error(`Could not list Firebase ${name} records (${response.status}).`);
            }
            const payload = await response.json();
            for (const document of payload.documents || []) {
              const id = document.name.split('/').pop();
              records.push({
                id,
                exists: true,
                data: () => decodeFirestoreFields(document.fields || {})
              });
            }
            pageToken = payload.nextPageToken || '';
          } while (pageToken);
          return records;
        },
        doc(id) {
          const documentId = String(id);
          const key = `${name}:${documentId}`;
          return {
            async get() {
              if (name === 'integrationSettings' || name === 'integrationLinks') {
                const data = await env.ODOO_DATA.get(key, 'json');
                return { id: documentId, exists: data !== null, data: () => data };
              }

              const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/databases/(default)/documents/${encodeURIComponent(name)}/${encodeURIComponent(documentId)}`;
              const response = await fetch(url, {
                headers: { Authorization: `Bearer ${idToken}` }
              });
              if (response.status === 404) {
                return { id: documentId, exists: false, data: () => undefined };
              }
              if (!response.ok) {
                throw new Error(`Could not read Firebase record (${response.status}).`);
              }
              const document = await response.json();
              const data = decodeFirestoreFields(document.fields || {});
              return { id: documentId, exists: true, data: () => data };
            },
            async set(value, options = {}) {
              if (name !== 'integrationSettings' && name !== 'integrationLinks') {
                throw new Error('This Odoo Worker cannot write to that Firebase collection.');
              }
              const existing = options.merge ? await env.ODOO_DATA.get(key, 'json') : null;
              await env.ODOO_DATA.put(key, JSON.stringify({ ...(existing || {}), ...value }));
            }
          };
        }
      };
    }
  };
}

function corsHeaders(request) {
  return {
    'Access-Control-Allow-Origin': request.headers.get('Origin') || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

function jsonResponse(request, body, status = 200) {
  return Response.json(body, {
    status,
    headers: corsHeaders(request)
  });
}

function statusFor(error) {
  if (error.code === 'unauthenticated') return 401;
  if (error.code === 'permission-denied') return 403;
  return 502;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }
    if (request.method !== 'POST') {
      return jsonResponse(request, { error: { message: 'Use POST for Odoo requests.' } }, 405);
    }
    if (!env.FIREBASE_PROJECT_ID || !env.ODOO_DATA) {
      return jsonResponse(request, { error: { message: 'Cloudflare Worker is not fully configured.' } }, 503);
    }

    const routeName = new URL(request.url).pathname.replace(/^\/+|\/+$/g, '');
    const handler = routes[routeName];
    if (!handler) return jsonResponse(request, { error: { message: 'Unknown Odoo operation.' } }, 404);

    try {
      const authorization = request.headers.get('Authorization') || '';
      const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
      if (!tokenMatch) {
        throw new odoo._private.OdooError('unauthenticated', 'Please sign in first.');
      }
      const uid = await verifyFirebaseToken(tokenMatch[1], env.FIREBASE_PROJECT_ID);
      const data = await request.json();
      const result = await handler(
        { auth: { uid }, data },
        { db: createDb(env, tokenMatch[1]), apiKey: env.ODOO_API_KEY || '' }
      );
      return jsonResponse(request, { data: result });
    } catch (error) {
      const status = statusFor(error);
      return jsonResponse(request, { error: { message: String(error.message || 'Odoo request failed.').slice(0, 500) } }, status);
    }
  }
};

export {
  decodeFirestoreFields,
  decodeFirestoreValue,
  verifyFirebaseToken
};
