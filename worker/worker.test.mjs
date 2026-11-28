import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { decodeFirestoreFields, verifyFirebaseToken } from './index.mjs';

function base64Url(value) {
  return Buffer.from(value).toString('base64url');
}

test('Firestore REST values decode nested maps, arrays, numbers, and booleans', () => {
  assert.deepEqual(decodeFirestoreFields({
    name: { stringValue: 'Customer' },
    amount: { doubleValue: 12.5 },
    enabled: { booleanValue: true },
    list: { arrayValue: { values: [{ integerValue: '4' }, { nullValue: null }] } },
    address: { mapValue: { fields: { city: { stringValue: 'Dhaka' } } } }
  }), {
    name: 'Customer',
    amount: 12.5,
    enabled: true,
    list: [4, null],
    address: { city: 'Dhaka' }
  });
});

test('Firebase tokens require a valid signature and the expected project audience', async () => {
  const originalFetch = globalThis.fetch;
  const pair = await webcrypto.subtle.generateKey({
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256'
  }, true, ['sign', 'verify']);
  const publicJwk = await webcrypto.subtle.exportKey('jwk', pair.publicKey);
  publicJwk.kid = 'test-key';
  publicJwk.alg = 'RS256';
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', kid: 'test-key' }));
  const payload = base64Url(JSON.stringify({
    aud: 'test-project',
    iss: 'https://securetoken.google.com/test-project',
    sub: 'user-1',
    iat: now,
    exp: now + 300
  }));
  const content = `${header}.${payload}`;
  const signature = await webcrypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    pair.privateKey,
    new TextEncoder().encode(content)
  );
  const token = `${content}.${base64Url(signature)}`;
  globalThis.fetch = async () => new Response(
    JSON.stringify({ keys: [publicJwk] }),
    { headers: { 'Cache-Control': 'max-age=3600' } }
  );

  try {
    assert.equal(await verifyFirebaseToken(token, 'test-project'), 'user-1');
    await assert.rejects(verifyFirebaseToken(token, 'other-project'), /Invalid or expired/);
    await assert.rejects(
      verifyFirebaseToken(`${content}.${base64Url(new Uint8Array([1, 2, 3]))}`, 'test-project'),
      /Invalid Firebase sign-in token/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
