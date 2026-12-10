import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { diditVerification } from '../kai-test/didit-verification.mjs';

const { GCLOUD_PROJECT: project, FIRESTORE_EMULATOR_HOST: storeHost, FIREBASE_AUTH_EMULATOR_HOST: authHost } = process.env;
assert.equal(project, 'demo-hobbyhub');
for (const host of [storeHost, authHost]) assert.match(host ?? '', /^127\.0\.0\.1:\d+$/);
const require = createRequire(new URL('../kai-test/package.json', import.meta.url));
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const app = initializeApp({ projectId: project });
const db = getFirestore(app);
const root = `http://${storeHost}/v1/projects/${project}/databases/(default)/documents/`;
const access = uid => db.doc('adultAccess/' + uid).get();
const workflowId = randomUUID();
const records = new Map();
let now = Date.now();
const provider = {
  workflowId,
  async create(reference, scenario) {
    const id = randomUUID();
    records.set(id, {
      session_id: id, workflow_id: workflowId, vendor_data: reference, session_kind: 'user',
      environment: 'sandbox', sandbox_scenario: scenario, status: 'Not Started',
      status_override: null, decision_trace: { decided_by: 'automatic' }
    });
    return { ...records.get(id), url: 'https://verify.didit.me/session/fixture', expires_at: new Date(now + 3600000).toISOString() };
  },
  async decision(id) { return records.get(id); }
};
const service = diditVerification(db, provider, () => now);
let server;
const signUp = async () => {
  const response = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: randomUUID() + '@example.test', password: randomUUID(), returnSecureToken: true })
  });
  assert.equal(response.status, 200);
  return response.json();
};

try {
  const [adult, minor, outsider] = await Promise.all([signUp(), signUp(), signUp()]);
  assert.deepEqual(await service.start(adult.localId, 'approve'), { status: 'pending', url: 'https://verify.didit.me/session/fixture' });
  assert.deepEqual(await service.start(adult.localId, 'approve'), { status: 'pending' });
  const adultResult = [...records.values()][0];
  const stored = (await db.doc('diditSandboxAttempts/' + adult.localId).get()).data();
  assert.notEqual(stored.reference, adult.localId);
  assert(!Object.hasOwn(stored, 'url'));
  assert.equal((await service.refresh(adult.localId)).status, 'pending');
  assert.equal((await access(adult.localId)).exists, false);
  adultResult.status = 'Approved';
  adultResult.id_verifications = [{ status: 'Approved', age: 18, document_number: 'fixture-only' }];
  now += 2100;
  assert.equal((await service.refresh(adult.localId)).status, 'approved');
  assert.deepEqual(Object.keys((await access(adult.localId)).data()).sort(), ['policyVersion', 'validUntil']);
  assert.equal((await service.refresh(outsider.localId)).status, 'retry');
  assert.equal((await access(outsider.localId)).exists, false);
  for (const path of ['adultAccess/' + adult.localId, 'diditSandboxAttempts/' + adult.localId]) {
    const denied = await fetch(root + path, { headers: { authorization: 'Bearer ' + outsider.idToken } });
    assert.equal(denied.status, 403);
  }
  await service.start(minor.localId, 'decline_minimum_age');
  const minorResult = [...records.values()][1];
  minorResult.status = 'Approved';
  minorResult.id_verifications = [{ status: 'Approved', age: 17 }];
  assert.equal((await service.refresh(minor.localId)).status, 'denied');
  assert.equal((await access(minor.localId)).exists, false);

  now += 2100;
  adultResult.status = 'Declined';
  assert.equal((await service.refresh(adult.localId)).status, 'denied');
  assert.equal((await access(adult.localId)).exists, false);

  const verifiedEmail = randomUUID() + '@example.test';
  const password = randomUUID();
  const verifiedUser = await getAuth(app).createUser({ email: verifiedEmail, password, emailVerified: true });
  const login = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: verifiedEmail, password, returnSecureToken: true })
  });
  assert.equal(login.status, 200);
  const verifiedToken = (await login.json()).idToken;
  server = spawn(process.execPath, [fileURLToPath(new URL('../kai-test/didit-server.mjs', import.meta.url))], {
    env: { ...process.env, DIDIT_SANDBOX_API_KEY: 'sk_live_deliberately_disabled', DIDIT_SANDBOX_WORKFLOW_ID: workflowId },
    stdio: 'ignore'
  });
  const url = 'http://127.0.0.1:5003/didit-sandbox';
  let ready;
  for (let n = 0; n < 20; n++) {
    try {
      ready = await fetch(url, { method: 'OPTIONS', headers: { Origin: 'http://localhost:3000' } });
      break;
    } catch { await delay(250); }
  }
  assert.equal(ready?.status, 204);
  assert.equal(ready.headers.get('access-control-allow-origin'), 'http://localhost:3000');
  const call = (token, body, origin = 'http://localhost:3000') => fetch(url, {
    method: 'POST', headers: { origin, 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }) },
    body: JSON.stringify(body)
  });
  const start = { action: 'start', scenario: 'approve', restart: false };
  assert.equal((await call(null, start)).status, 401);
  assert.equal((await call(outsider.idToken, start)).status, 403);
  assert.equal((await call(verifiedToken, start, 'https://hobbyhub.app.br')).status, 403);
  assert.equal((await call(verifiedToken, { action: 'refresh', sessionId: adultResult.session_id })).status, 400);
  const liveBlocked = await call(verifiedToken, start);
  assert.equal(liveBlocked.status, 503);
  assert.deepEqual(await liveBlocked.json(), { code: 'configuration-required' });
  assert.equal((await db.doc('diditSandboxAttempts/' + verifiedUser.uid).get()).exists, false);
  console.log('Didit em sandbox simulado: vínculo por conta, 18+, bloqueio e revogação verificados no Firebase local.');
} finally {
  server?.kill();
  await db.terminate();
  await deleteApp(app);
}
