import assert from 'node:assert/strict';
import test from 'node:test';
import { galleryPilotHandler } from '../functions/gallery-pilot.mjs';

const asset = '3f19b335-d0c4-4d72-9e35-1ef34aafa1fb';
const png = Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13]);
const mp4 = Buffer.from('0000ftypisom');
const settings = { enabled: true, uids: ['one', 'two'] };
async function request({ method = 'GET', route = '/profile/one/one/image/' + asset, uid = 'two', config = settings,
  record, bytes = png, type = 'image/png', verified = true, groupMember = false, uploadAvailable = true } = {}) {
  const calls = [];
  const out = {
    headers: {},
    set(name, value) { this.headers[name] = value; return this; },
    status(code) { this.code = code; return this; },
    json(value) { this.body = value; return this; },
    type(value) { return this.set('Content-Type', value); },
    send(value) { this.body = value; return this; }
  };
  await galleryPilotHandler({
    verify: async () => ({ uid, email_verified: verified }),
    settings: async () => config,
    readRecord: async () => record,
    isGroupMember: async () => groupMember,
    reserveUpload: async () => uploadAvailable,
    save: async (...args) => { calls.push(['save', ...args]); return true; },
    read: async path => { calls.push(['read', path]); return { type, bytes }; },
    remove: async path => calls.push(['remove', path])
  })({ method, path: route, rawBody: bytes,
    get: name => ({ authorization: uid ? 'Bearer test-token' : '', 'content-type': type })[name]
  }, out);
  return { out, calls };
}

test('only the verified pilot group can access the gallery', async () => {
  assert.equal((await request({ route: '/', uid: '' })).out.code, 401);
  assert.equal((await request({ route: '/', uid: 'outside' })).out.code, 403);
  assert.equal((await request({ route: '/', config: { ...settings, enabled: false } })).out.code, 403);
  assert.equal((await request({ route: '/' })).out.code, 200);
  assert.equal((await request({ method: 'POST' })).out.code, 403);
});

test('open gallery accepts verified accounts, enforces owner writes and refuses over-limit uploads', async () => {
  const config={enabled:true,open:true}, uid='new-member';
  assert.equal((await request({ config, uid, route:'/', verified:false })).out.code,403);
  assert.deepEqual((await request({ config, uid, route:'/' })).out.body,{ enabled:true, open:true });
  assert.equal((await request({ config, uid, method:'POST' })).out.code,403);
  const upload={config,uid,method:'POST',route:'/profile/new-member/new-member/image/'+asset};
  const limited=await request({...upload,uploadAvailable:false});
  assert.equal(limited.out.code,429);
  assert.deepEqual(limited.calls,[]);
  assert.equal((await request(upload)).out.code,201);
});

test('community attachments require current community membership even if the post exists', async () => {
  const opts={ config:{enabled:true,open:true},route:'/posts/one/post/image/'+asset,
    record:{userId:'one',photoAsset:asset,groupId:'community'} };
  const outside=await request(opts);
  assert.equal(outside.out.code,404);
  assert.deepEqual(outside.calls,[]);
  assert.equal((await request({...opts,groupMember:true})).out.code,200);
  assert.equal((await request({...opts,uid:'one',method:'DELETE'})).out.code,409);
});

test('uploads accept image and video signatures and reject oversize and mismatched data', async () => {
  const photo = await request({ method: 'POST', uid: 'one' });
  assert.equal(photo.out.code, 201);
  assert.equal(photo.calls[0][1], 'profile/one/one/image/' + asset);
  const video = { method: 'POST', uid: 'one', route: '/posts/one/post/video/' + asset, bytes: mp4, type: 'video/mp4' };
  assert.equal((await request(video)).out.code, 201);
  assert.equal((await request({ ...video, bytes: png })).out.code, 415);
  assert.equal((await request({ ...video, bytes: Buffer.alloc(30 * 1024 * 1024 + 1) })).out.code, 413);
});

test('images are available only while the corresponding profile or publication links the file', async () => {
  const before = await request();
  assert.equal(before.out.code, 404);
  assert.deepEqual(before.calls, []);
  const visible = await request({ record: { uid: 'one', photoAsset: asset } });
  assert.equal(visible.out.code, 200);
  assert.equal(visible.out.headers['Cache-Control'], 'private, no-store');
  const post = { route: '/posts/one/post/image/' + asset, record: { userId: 'two', photoAsset: asset } };
  assert.equal((await request(post)).out.code, 404);
  assert.equal((await request({ ...post, record: { userId: 'one', photoAsset: asset } })).out.code, 200);
});

test('the owner can clean up a failed upload, replacement or removal', async () => {
  const opts = { method: 'DELETE', uid: 'one' };
  const linked = await request({ ...opts, record: { uid: 'one', photoAsset: asset } });
  assert.equal(linked.out.code, 409);
  assert.deepEqual(linked.calls, []);
  const removed = await request({ ...opts, record: { uid: 'one' } });
  assert.equal(removed.out.code, 204);
  assert.deepEqual(removed.calls, [['remove', 'profile/one/one/image/' + asset]]);
});
