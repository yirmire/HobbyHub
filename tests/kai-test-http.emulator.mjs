import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const { GCLOUD_PROJECT: project, FIREBASE_AUTH_EMULATOR_HOST: auth, FIRESTORE_EMULATOR_HOST: store } = process.env;
assert.equal(project, 'demo-hobbyhub');
for (const host of [auth, store]) assert.match(host ?? '', /^127\.0\.0\.1:\d+$/);
const direct = process.argv.includes('--direct-http');
const fn = `http://127.0.0.1:${direct ? 5002 : 5001}/demo-hobbyhub/southamerica-east1/kaiTest`;
const authRoot = `http://${auth}/identitytoolkit.googleapis.com/v1/`;
const firestore = `http://${store}/v1/projects/${project}/databases/(default)/documents/`;
const json = (method, body, token) => ({
  method,
  headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
  body: body && JSON.stringify(body)
});
const payload = { email: randomUUID() + '@example.test', password: randomUUID(), returnSecureToken: true };

let methodStatus;
for (let check = 0; check < 20; check++) {
  try {
    methodStatus = (await fetch(fn, { signal: AbortSignal.timeout(5000) })).status;
    break;
  } catch {
    await delay(250);
  }
}
assert.equal(methodStatus, 405);
const preflight = await fetch(fn, {
  method: 'OPTIONS',
  headers: {
    Origin: 'http://127.0.0.1:3000',
    'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'authorization, content-type'
  }
});
assert.equal(preflight.status, 204);
assert.equal(preflight.headers.get('access-control-allow-origin'), 'http://127.0.0.1:3000');
assert.equal((await fetch(fn, json('POST', { action: 'start' }))).status, 401);
const registered = await fetch(authRoot + 'accounts:signUp?key=demo', json('POST', payload));
assert.equal(registered.status, 200);
const { localId, idToken } = await registered.json();
assert.equal((await fetch(fn, json('POST', { action: 'start' }, idToken))).status, 403);
const updated = await fetch(authRoot + 'projects/' + project + '/accounts:update',
  json('POST', { localId, emailVerified: true }, 'owner'));
assert.equal(updated.status, 200);
const signedIn = await fetch(authRoot + 'accounts:signInWithPassword?key=demo', json('POST', payload));
assert.equal(signedIn.status, 200);
const verified = (await signedIn.json()).idToken;
const attempt = await fetch(fn, json('POST', { action: 'start' }, verified));
if (direct) {
  assert.equal(attempt.status, 200);
  const result = await attempt.json();
  assert.deepEqual(Object.keys(result).sort(), ['attemptId', 'publishableKey', 'status']);
  assert.equal(result.publishableKey, 'kgp_test_fixture');
  assert.equal(result.status, 'ready');
  assert.equal((await fetch(firestore + 'adultAccess/' + localId, json('GET', null, 'owner'))).status, 404);
  console.log('Direct Kai HTTP runner passed CORS, Auth and Firestore checks without external requests.');
  process.exit(0);
}
assert.equal(attempt.status, 503, 'test must run with an inert secret');
assert.deepEqual(await attempt.json(), { code: 'unavailable' });

const approval = firestore + 'adultAccess/' + localId;
assert.equal((await fetch(approval, json('PATCH', { fields: {
  policyVersion: { integerValue: '1' },
  validUntil: { timestampValue: new Date(Date.now() + 60000).toISOString() }
} }, 'owner'))).status, 200);
assert.equal((await fetch(authRoot + 'accounts:delete?key=demo', json('POST', { idToken: verified }))).status, 200);
let removed = false;
for (let check = 0; check < 20; check++) {
  if ((await fetch(approval, json('GET', null, 'owner'))).status === 404) { removed = true; break; }
  await delay(250);
}
assert(removed, 'Firebase Auth deletion must trigger revocation');
console.log('Local HTTP function and Firebase deletion trigger passed with no Kai credentials.');
