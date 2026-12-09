import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { hobbyHubNowNotices, hobbyHubNowPilot } from '../functions/hobbyhub-now-pilot.mjs';
import { hobbyHubNowHandler } from '../functions/hobbyhub-now-http.mjs';

const { GCLOUD_PROJECT: projectId, FIRESTORE_EMULATOR_HOST: firestoreHost, FIREBASE_AUTH_EMULATOR_HOST: authHost } = process.env;
assert.match(projectId ?? '', /^demo-/);
assert.match(firestoreHost ?? '', /^127\.0\.0\.1:\d+$/);
assert.match(authHost ?? '', /^127\.0\.0\.1:\d+$/);
const require = createRequire(import.meta.url);
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');
const app = initializeApp({ projectId });
const db = getFirestore(app);
const pilotDb = getFirestore(app, 'hobbyhub-now-pilot');
const auth = getAuth(app);
const groupId = 'wGYz0ohk0Svhb1MLtpZ8';
const base = 'artifacts/' + projectId;
const storePath = 'http://' + firestoreHost + '/v1/projects/' + projectId + '/databases/';

async function register() {
  const response = await fetch('http://' + authHost + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: randomUUID() + '@example.test', password: randomUUID(), returnSecureToken: true })
  });
  assert.equal(response.status, 200);
  return response.json();
}

try {
  const [first, second, outsider] = await Promise.all([register(), register(), register()]);
  const allowed = new Set([first.localId, second.localId]);
  await db.doc(base + '/public/data/groups/' + groupId).set({
    name: 'Conversas aleatórias 🍃', hobby: 'Outros',
    members: [first.localId, second.localId, outsider.localId]
  });
  const otherGroupId = 'segunda-comunidade';
  await db.doc(base + '/public/data/groups/' + otherGroupId).set({ name:'Segunda comunidade', members:[first.localId] });
  const now = Date.parse('2026-12-04T14:00:00Z');
  const service = hobbyHubNowPilot(pilotDb, {
    projectId, groupId, accessDb: db, clock: () => now, increment: value => FieldValue.increment(value),
    isPilotMember: uid => allowed.has(uid)
  });
  const otherService = hobbyHubNowPilot(pilotDb, { projectId, groupId:otherGroupId, accessDb:db, clock:() => now, isPilotMember: uid => allowed.has(uid) });
  const handler = hobbyHubNowHandler({
    verify: async token => {
      const account = await auth.verifyIdToken(token);
      return allowed.has(account.uid) ? account : null;
    },
    serviceFor: group => group === groupId ? service : group === otherGroupId ? otherService : null,
    noticesFor: uid => hobbyHubNowNotices(pilotDb, projectId, uid, now)
  });
  const request = async (account, action, args = {}) => {
    const response = { set() { return this; }, status(value) { this.code = value; return this; }, json(value) { this.body = value; } };
    await handler({ method:'POST', body:{ groupId, action, ...args }, get: () => 'Bearer ' + account.idToken }, response);
    return response;
  };
  const baseIntent = { activity:'Atividade fictícia', hobby:'Fotografia', time:'today', goal:'meet', optIn:true };
  assert.equal((await request(outsider, 'publish', { intent:baseIntent })).code, 403);
  assert.equal((await request(first, 'publish', { groupId:'outra-comunidade', intent:baseIntent })).code, 404);
  assert.equal((await request(first, 'publish', { intent:baseIntent })).code, 201);
  assert.equal((await request(second, 'publish', { intent:{ ...baseIntent, hobby:'Leitura' } })).code, 201);
  assert.deepEqual((await request(first, 'suggest')).body, []);
  assert.equal((await request(second, 'publish', { intent:baseIntent })).code, 201);
  assert.deepEqual((await request(first, 'dashboard', { groupId:otherGroupId })).body, {intent:null,suggestions:[]});
  assert.equal((await request(second, 'dashboard', { groupId:otherGroupId })).code, 404);
  await assert.rejects(() => service.publish(outsider.localId, baseIntent), /Comunidade indisponível/);
  const [match] = (await request(first, 'suggest')).body;
  assert(!Object.values(match).includes(second.localId));
  assert.equal((await request(first, 'accepted', { matchId:match.id })).body.state, 'waiting');
  assert.deepEqual((await request(first, 'notices')).body, []);
  assert.equal((await request(second, 'accepted', { matchId:match.id })).body.state, 'mutual');
  const dashboard = (await request(first, 'dashboard')).body;
  assert.equal(dashboard.intent.activity, baseIntent.activity);
  assert.equal(dashboard.suggestions[0].mutual, true);
  assert.equal(Object.hasOwn(dashboard.suggestions[0], 'peer'), false);
  assert.deepEqual((await request(first, 'status', { matchId:match.id })).body, {state:'mutual',peer:second.localId});
  assert.equal((await request(second, 'accepted', { matchId:match.id })).body.state, 'mutual');
  const notices = (await request(first, 'notices', { uid:second.localId, groupId:undefined })).body;
  assert.deepEqual(notices, [{
    matchId:match.id, groupId, actorId:second.localId, createdAt:now, expiresAt:dashboard.intent.expiresAt
  }]);
  assert.deepEqual((await request(second, 'notices', { uid:first.localId })).body, []);
  assert.equal((await request(outsider, 'notices')).code, 403);
  assert.deepEqual(await hobbyHubNowNotices(pilotDb, projectId, first.localId, dashboard.intent.expiresAt), []);
  assert.deepEqual((await pilotDb.doc(base + '/nowDailyMetrics/2026-12-04').get()).data(), {
    intentionsCreated: 3, suggestionsCreated: 1, mutualAccepts: 1
  });
  const privatePath = base + '/nowPilots/' + groupId + '/nowIntentions/' + first.localId;
  assert.equal((await pilotDb.doc(privatePath).get()).exists, true);
  assert.equal((await db.doc(privatePath).get()).exists, false);
  // The CLI loads rules for the default emulator database only. Named database rules are verified on deployment.
  const directRead = await fetch(storePath + '(default)/documents/' + privatePath, { headers:{authorization:'Bearer ' + first.idToken} });
  assert.equal(directRead.status, 403);
  const block = db.doc(base + '/public/data/members/' + second.localId + '/blocked/' + first.localId);
  await block.set({});
  assert.deepEqual((await request(first, 'notices')).body, []);
  assert.deepEqual((await request(first, 'suggest')).body, []);
  assert.equal((await request(first, 'status', { matchId:match.id })).body.state, 'unavailable');
  await block.delete();
  const reverseBlock = db.doc(base + '/public/data/members/' + first.localId + '/blocked/' + second.localId);
  await reverseBlock.set({});
  assert.deepEqual((await request(first, 'notices')).body, []);
  await reverseBlock.delete();
  allowed.delete(second.localId);
  assert.deepEqual((await request(first, 'notices')).body, []);
  assert.deepEqual((await request(first, 'suggest')).body, []);
  allowed.add(second.localId);
  const adolescent = db.doc(base + '/adolescentProtection/' + second.localId);
  await adolescent.set({});
  assert.deepEqual((await request(first, 'notices')).body, []);
  assert.equal((await request(second, 'suggest')).code, 404);
  await adolescent.delete();
  assert.deepEqual((await request(first, 'notices')).body, notices);
  await db.doc(base + '/closedAccounts/' + second.localId).set({});
  assert.deepEqual((await request(first, 'notices')).body, []);
  assert.equal((await request(first, 'status', { matchId:match.id })).body.state, 'unavailable');
  assert.equal((await request(second, 'suggest')).code, 404);
  console.log('Login no emulador, banco separado, hobby escolhido, aceite mútuo e conta encerrada verificados.');
} finally {
  await pilotDb.terminate();
  await db.terminate();
  await deleteApp(app);
}
