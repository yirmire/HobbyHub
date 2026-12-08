import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { seedAdultAccess } from './adult-access-fixture.mjs';

const { FIRESTORE_EMULATOR_HOST: store, FIREBASE_AUTH_EMULATOR_HOST: auth, GCLOUD_PROJECT: demo } = process.env;
assert.match(store || '', /^127\.0\.0\.1:\d+$/);
assert.match(auth || '', /^127\.0\.0\.1:\d+$/);
assert.match(demo || '', /^demo-/);
const documentRoot = 'projects/' + demo + '/databases/(default)/documents';
const url = 'http://' + store + '/v1/' + documentRoot;
const root = '/artifacts/hubbyhub-98c71';
const authUrl = 'http://' + auth + '/identitytoolkit.googleapis.com/v1';
const json = (method, token, body) => ({ method, headers: {
  'content-type': 'application/json', connection: 'close', ...(token ? { authorization: 'Bearer ' + token } : {})
}, ...(body ? { body: JSON.stringify(body) } : {}) });
const str = stringValue => ({ stringValue });

async function account() {
  const payload = { email: randomUUID() + '@example.test', password: randomUUID(), returnSecureToken: true };
  const created = await fetch(authUrl + '/accounts:signUp?key=demo', json('POST', null, payload));
  assert.equal(created.status, 200);
  const { localId } = await created.json();
  const updated = await fetch(authUrl + '/projects/' + demo + '/accounts:update',
    json('POST', 'owner', { localId, emailVerified: true }));
  assert.equal(updated.status, 200);
  const verified = await fetch(authUrl + '/accounts:signInWithPassword?key=demo', json('POST', null, payload));
  assert.equal(verified.status, 200);
  return verified.json();
}

const owner = await account();
const reviewer = await account();
const other = await account();
await Promise.all([owner, reviewer, other].map(account => seedAdultAccess(account.localId)));
const request = root + '/accountClosureRequests/' + owner.localId;
const marker = root + '/closedAccounts/' + owner.localId;
const role = root + '/accountClosureReviewers/' + reviewer.localId;
const thread = root + '/dm_threads/synthetic-thread';
const profile = root + '/public/data/members/' + owner.localId;
const timestamp = fieldPath => ({ fieldPath, setToServerValue: 'REQUEST_TIME' });
const write = (path, fields, stamps, update = false) => ({
  update: { name: documentRoot + path, fields },
  ...(update ? { updateMask: { fieldPaths: Object.keys(fields) } } : {}),
  updateTransforms: stamps.map(timestamp)
});
const commit = (account, ...writes) => fetch(url + ':commit', json('POST', account, { writes }));
const read = (account, path) => fetch(url + path, json('GET', account));

assert.equal((await commit('owner', write(role, {}, []), write(thread, {
  participants: { arrayValue: { values: [str(owner.localId), str(other.localId)] } }
}, []), write(profile, { uid: str(owner.localId) }, []))).status, 200);
assert.equal((await commit(owner.idToken, write(request, { status: str('received') }, ['createdAt', 'updatedAt']))).status, 200);
assert.equal((await read(owner.idToken, request)).status, 200);
assert.equal((await read(other.idToken, request)).status, 403);
assert.equal((await read(owner.idToken, thread)).status, 200);
assert.equal((await commit(other.idToken, write(request, { status: str('verified') }, ['updatedAt'], true))).status, 403);
assert.equal((await commit(reviewer.idToken, write(request, { status: str('verified') }, ['updatedAt'], true))).status, 200);
assert.equal((await commit(reviewer.idToken, write(marker, {}, ['blockedAt']))).status, 403);
assert.equal((await commit(reviewer.idToken, write(request, { status: str('blocked') }, ['updatedAt'], true),
  write(marker, {}, ['blockedAt']))).status, 200);
assert.equal((await read(owner.idToken, thread)).status, 403);
assert.equal((await read(other.idToken, thread)).status, 200);
assert.equal((await commit(reviewer.idToken, write(request, { status: str('completed') }, ['updatedAt'], true))).status, 403);
assert.equal((await commit('owner', { delete: documentRoot + profile })).status, 200);
assert.equal((await commit(reviewer.idToken, write(request, { status: str('completed') }, ['updatedAt'], true))).status, 200);
assert.equal((await read(reviewer.idToken, request)).status, 200);
console.log('Pedido, fila privada, bloqueio de sessão e conclusão testados com contas fictícias.');
