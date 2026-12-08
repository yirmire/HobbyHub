import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { seedAdultAccess } from './adult-access-fixture.mjs';

const { FIREBASE_AUTH_EMULATOR_HOST: auth, FIRESTORE_EMULATOR_HOST: store,
  FIREBASE_STORAGE_EMULATOR_HOST: storage, GCLOUD_PROJECT: project } = process.env;
for (const host of [auth, store, storage]) assert.match(host ?? '', /^127\.0\.0\.1:\d+$/);
assert.match(project ?? '', /^demo-/);
const base = `http://${store}/v1/projects/${project}/databases/(default)/documents/`;
const projectPath = 'artifacts/hubbyhub-98c71/';
const str = stringValue => ({ stringValue });
const options = (token, method = 'GET', body) => ({
  method,
  headers: {
    'content-type': 'application/json',
    ...(token ? { authorization: 'Bearer ' + token } : {})
  },
  body: body && JSON.stringify(body)
});
const read = (token, path) => fetch(base + path, options(token));
const patch = (token, path, fields) => fetch(base + path, options(token, 'PATCH', { fields }));
async function register() {
  const response = await fetch(
    `http://${auth}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`,
    options(null, 'POST', { email: randomUUID() + '@example.test', password: randomUUID(), returnSecureToken: true })
  );
  assert.equal(response.status, 200);
  return response.json();
}

const [adult, minor, unverified] = await Promise.all([register(), register(), register()]);
await seedAdultAccess(adult.localId);
const ownAccess = 'adultAccess/' + adult.localId;
const adultRecord = (await (await read(adult.idToken, ownAccess)).json()).fields;
assert.deepEqual(Object.keys(adultRecord).sort(), ['policyVersion', 'validUntil']);

const now = { integerValue: String(Date.now()) };
const paths = [
  ['public/data/posts/feed', { userId: str(adult.localId), content: str('Teste') }],
  ['public/data/groups/group', { createdBy: str(adult.localId), name: str('Grupo'),
    members: { arrayValue: { values: [adult, minor, unverified].map(account => str(account.localId)) } } }],
  ['public/data/members/' + adult.localId, { uid: str(adult.localId), name: str('Perfil') }],
  ['public/data/messages/global', { senderId: str(adult.localId), scope: str('global'), text: str('Mensagem') }],
  ['dm_threads/thread', { participants: { arrayValue: { values: [adult, minor, unverified].map(account => str(account.localId)) } } }],
  ['dm_threads/thread/messages/message', { senderId: str(adult.localId), text: str('Conversa'), createdAt: now }]
];
for (const [relativePath, fields] of paths) {
  const path = projectPath + relativePath;
  assert.equal((await patch('owner', path, fields)).status, 200, path);
  assert.equal((await read(adult.idToken, path)).status, 200, path);
  for (const token of [null, minor.idToken, unverified.idToken]) {
    assert.equal((await read(token, path)).status, 403, path);
    assert.equal((await patch(token, path, fields)).status, 403, path);
  }
}

// Only the owner can read the approval. Copying its contents grants no access.
assert.equal((await read(unverified.idToken, 'adultAccess/' + unverified.localId)).status, 404);
assert.equal((await read(minor.idToken, ownAccess)).status, 403);
assert.equal((await read(adult.idToken, 'adultAccess')).status, 403);
assert.equal((await patch(adult.idToken, ownAccess, adultRecord)).status, 403);
assert.equal((await patch(minor.idToken, 'adultAccess/' + minor.localId, adultRecord)).status, 403);
assert.equal((await patch(unverified.idToken, 'adultAccess/' + unverified.localId, {
  ...adultRecord, policyVersion: str('1')
})).status, 403);

const storageUrl = `http://${storage}/v0/b/${project}.appspot.com/o`;
const media = 'directAudio/fixture';
for (const token of [null, adult.idToken, unverified.idToken]) {
  assert.equal((await fetch(storageUrl + '/' + encodeURIComponent(media) + '?alt=media', options(token))).status, 403);
  const upload = await fetch(storageUrl + '?name=' + encodeURIComponent(media), {
    method: 'POST',
    headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), 'content-type': 'audio/wav' },
    body: 'fixture'
  });
  assert.equal(upload.status, 403);
}

await seedAdultAccess(adult.localId, Date.now() - 1000);
assert.equal((await read(adult.idToken, projectPath + paths[0][0])).status, 403);
await seedAdultAccess(adult.localId);
assert.equal((await read(adult.idToken, projectPath + paths[0][0])).status, 200);
assert.equal((await fetch(base + ownAccess, options('owner', 'DELETE'))).status, 200);
assert.equal((await read(adult.idToken, projectPath + paths[0][0])).status, 403);

console.log('Firestore e Storage negaram acesso sem aprovação, gravação indevida e reutilização entre contas. Expiração e revogação verificadas.');
