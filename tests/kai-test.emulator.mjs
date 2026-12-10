import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { KaiError } from '../kai-test/kai-api.mjs';
import { verificationService } from '../kai-test/verification.mjs';

const { GCLOUD_PROJECT: project, FIRESTORE_EMULATOR_HOST: storeHost, FIREBASE_AUTH_EMULATOR_HOST: authHost } = process.env;
assert.equal(project, 'demo-hobbyhub');
for (const host of [storeHost, authHost]) assert.match(host ?? '', /^127\.0\.0\.1:\d+$/);
const require = createRequire(new URL('../kai-test/package.json', import.meta.url));
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const app = initializeApp({ projectId: project });
const db = getFirestore(app);
const auth = getAuth(app);
const root = `http://${storeHost}/v1/projects/${project}/databases/(default)/documents/`;

async function user() {
  const email = randomUUID() + '@example.test';
  const password = randomUUID();
  const { uid } = await auth.createUser({ email, password, emailVerified: true });
  const response = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });
  assert.equal(response.status, 200);
  return { uid, token: (await response.json()).idToken };
}

function firestoreAs({ token }, path, fields) {
  return fetch(root + path, {
    method: fields ? 'PATCH' : 'GET',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: fields ? JSON.stringify({ fields }) : undefined
  });
}

let now = Date.now();
const sessions = new Map();
const challenges = new Map();
const claims = new Map();
const claimCalls = [];
const deletions = [];
let unavailable = false;
let deleteUnavailable = false;
const provider = {
  async claim(token) {
    claimCalls.push(token);
    if (token === 'timeout') throw new Error('timeout');
    if (!claims.has(token)) throw new KaiError(409);
    return claims.get(token);
  },
  async challenge(id) { return challenges.get(id); },
  async session(id) {
    if (unavailable) throw new KaiError(503);
    if (!sessions.has(id)) throw new KaiError(404);
    return sessions.get(id);
  },
  async deleteSession(id) {
    if (deleteUnavailable) throw new KaiError(503);
    if (!sessions.delete(id)) throw new KaiError(404);
    deletions.push(id);
  }
};
const service = verificationService(db, provider, () => now);
const access = uid => db.doc('adultAccess/' + uid).get();
const createSession = (token, verifiedAge) => {
  const sessionId = randomUUID();
  const evidence = verifiedAge === undefined ? undefined : {
    verifiedAge, verifiedAt: new Date(now - 1000).toISOString()
  };
  sessions.set(sessionId, { sessionId, jurisdiction: 'BR', ageStatus: 'ADULT', ageVerification: evidence });
  claims.set(token, { type: 'session', status: 'PASS', sessionId });
  return sessionId;
};
async function claimFor(account, token) {
  const { attemptId } = await service.start(account.uid, false);
  await service.claim(account.uid, attemptId, token);
  return attemptId;
}

try {
  const [adult, minor, declared, outsider, raceA, raceB, expired] = await Promise.all(Array.from({ length: 7 }, user));
  const adultSession = createSession('adult-token', 18);
  const adultAttempt = await claimFor(adult, 'adult-token');
  assert.equal((await access(adult.uid)).exists, false, 'a claim alone must never approve');
  assert.equal((await service.refresh(adult.uid, adultAttempt)).status, 'approved');
  assert.equal((await access(adult.uid)).data().policyVersion, 1);
  const feed = 'artifacts/demo-hobbyhub/public/data/posts/kai-fixture';
  await db.doc(feed).set({ userId: adult.uid, content: 'Fictício' });
  assert.equal((await firestoreAs(adult, feed)).status, 200);
  for (const account of [minor, declared, outsider]) assert.equal((await firestoreAs(account, feed)).status, 403);

  createSession('minor-token', 17);
  const minorAttempt = await claimFor(minor, 'minor-token');
  assert.equal((await service.refresh(minor.uid, minorAttempt)).status, 'denied');
  assert.equal((await access(minor.uid)).exists, false);

  const declaredSession = createSession('declared-token');
  const declaredAttempt = await claimFor(declared, 'declared-token');
  assert.equal((await service.refresh(declared.uid, declaredAttempt)).status, 'needs-verification');
  assert.equal((await access(declared.uid)).exists, false);
  sessions.get(declaredSession).ageVerification = { verifiedAge: 18, verifiedAt: new Date(now).toISOString() };
  now += 2100;
  unavailable = true;
  await assert.rejects(service.refresh(declared.uid, declaredAttempt), error => error.status === 503);
  assert.equal((await access(declared.uid)).exists, false);
  now += 2100;
  unavailable = false;
  assert.equal((await service.refresh(declared.uid, declaredAttempt)).status, 'approved');

  const { attemptId: otherAttempt } = await service.start(outsider.uid, false);
  await assert.rejects(service.refresh(outsider.uid, adultAttempt), { code: 'stale-attempt' });
  await assert.rejects(service.claim(outsider.uid, otherAttempt, 'adult-token'), { code: 'used-result' });
  claims.set('different-token-same-session', { type: 'session', status: 'PASS', sessionId: adultSession });
  await assert.rejects(service.claim(outsider.uid, otherAttempt, 'different-token-same-session'), { code: 'used-result' });
  assert.equal((await access(outsider.uid)).exists, false);
  for (const path of ['kaiAccounts/' + adult.uid, 'kaiAccounts/' + outsider.uid, 'kaiReferences/anything',
    'kaiClaimDigests/anything', 'adultAccess/' + adult.uid]) {
    assert.equal((await firestoreAs(outsider, path)).status, 403);
    assert.equal((await firestoreAs(outsider, path, { permissions: { booleanValue: true } })).status, 403);
  }

  const { attemptId: expiredAttempt } = await service.start(expired.uid, false);
  await assert.rejects(service.claim(expired.uid, expiredAttempt, 'expired-token'), { code: 'invalid-token' });
  assert.equal((await access(expired.uid)).exists, false);
  now += 31000;
  const retryMinor = await service.start(minor.uid, true);
  claims.set('failed-result', { type: 'session', status: 'FAIL', sessionId: adultSession });
  await assert.rejects(service.claim(minor.uid, retryMinor.attemptId, 'failed-result'), { code: 'denied' });
  assert.equal((await access(minor.uid)).exists, false);
  const restarted = await service.start(expired.uid, true);
  await assert.rejects(service.claim(expired.uid, restarted.attemptId, 'timeout'));
  await assert.rejects(service.claim(expired.uid, restarted.attemptId, 'timeout'), { code: 'used-result' });
  assert.equal(claimCalls.filter(token => token === 'timeout').length, 1);

  const challengeId = randomUUID();
  claims.set('challenge-token', { type: 'challenge', status: 'PENDING', challengeId });
  challenges.set(challengeId, { status: 'PENDING' });
  const [startA, startB] = await Promise.all([service.start(raceA.uid, false), service.start(raceB.uid, false)]);
  const results = await Promise.allSettled([
    service.claim(raceA.uid, startA.attemptId, 'challenge-token'),
    service.claim(raceB.uid, startB.attemptId, 'challenge-token')
  ]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.find(result => result.status === 'rejected').reason.code, 'used-result');
  assert.equal(claimCalls.filter(token => token === 'challenge-token').length, 1);
  const [winner, attempt] = results[0].status === 'fulfilled' ? [raceA, startA] : [raceB, startB];
  assert.equal((await service.refresh(winner.uid, attempt.attemptId)).status, 'pending');
  assert.equal((await access(winner.uid)).exists, false);
  const promoted = createSession('unused-claim', 21);
  challenges.set(challengeId, { status: 'PASS', sessionId: promoted });
  now += 2100;
  assert.equal((await service.refresh(winner.uid, attempt.attemptId)).status, 'approved');

  deleteUnavailable = true;
  await assert.rejects(service.deleteAccount(winner.uid), error => error.status === 503);
  assert.equal((await access(winner.uid)).exists, false, 'revoke even if Kai is down');
  deleteUnavailable = false;
  await service.deleteAccount(winner.uid);
  await service.deleteAccount(winner.uid);
  assert.deepEqual(deletions, [promoted]);
  assert.equal((await db.collection('kaiAccounts/' + winner.uid + '/providerRefs').get()).size, 0);
  await assert.rejects(service.start(winner.uid, false), { code: 'denied' });

  console.log('Kai fixtures with Firebase emulators passed: adult proof, minors, declarations, concurrency, revocation and deletion.');
} finally {
  await db.terminate();
  await deleteApp(app);
}
