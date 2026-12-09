import test from 'node:test';
import assert from 'node:assert/strict';
import { hobbyHubNowHandler } from '../functions/hobbyhub-now-http.mjs';

test('the Now endpoint derives the acting account from Firebase and scopes the pilot', async () => {
  const calls = [];
  let noticeStatus = { state:'mutual', peer:'peer' };
  const service = {
    available: async uid => uid === 'member',
    currentIntent: async uid => ({ activity: uid + ' activity' }),
    suggest: async () => [{id:'fixture',accepted:true,mutual:true}],
    publish: async (uid, intent) => { calls.push([uid, intent]); return { id: 'fixture' }; },
    respond: async (...args) => { calls.push(args); return args[2] === 'status' ? noticeStatus : { state: 'waiting' }; }
  };
  const handle = hobbyHubNowHandler({
    verify: async token => token === 'valid-member' ? { uid: 'member' } : token === 'valid-other' ? {uid:'other'} : null,
    serviceFor: group => group === 'pilot' ? service : null,
    noticesFor: async uid => uid === 'member' ? [{matchId:'fixture',groupId:'pilot',actorId:'peer'}, {matchId:'fixture',groupId:'outside',actorId:'peer'}, {matchId:'fixture',groupId:'pilot',actorId:'spoofed'}] : []
  });
  async function request(body, bearer, method = 'POST') {
    const res = { set(){ return this; }, status(code){ this.code=code; return this; }, json(value){ this.body=value; return this; } };
    await handle({ method, body, get: () => bearer && 'Bearer ' + bearer }, res);
    return res;
  }
  const body = { groupId: 'pilot', action: 'publish', uid: 'spoofed', intent: { activity: 'Fotografia' } };
  assert.equal((await request(body)).code, 401);
  assert.equal((await request(body, 'invalid')).code, 403);
  assert.equal((await request({ ...body, groupId: 'outside' }, 'valid-member')).code, 404);
  assert.equal((await request(body, 'valid-other')).code, 404);
  assert.equal((await request(body, 'valid-member', 'GET')).code, 405);
  assert.equal((await request(body, 'valid-member')).code, 201);
  assert.deepEqual(calls[0], ['member', body.intent]);
  assert.equal((await request({ ...body, action: 'accepted', matchId: 'fixture' }, 'valid-member')).body.state, 'waiting');
  assert.deepEqual(calls[1], ['member', 'fixture', 'accepted']);
  assert.deepEqual((await request({ ...body, action:'dashboard' }, 'valid-member')).body, {
    intent:{activity:'member activity'}, suggestions:[{id:'fixture',accepted:true,mutual:true}]
  });
  assert.deepEqual((await request({ action:'notices', uid:'other' }, 'valid-member')).body, [{matchId:'fixture',groupId:'pilot',actorId:'peer'}]);
  noticeStatus = { state:'unavailable' };
  assert.deepEqual((await request({ action:'notices' }, 'valid-member')).body, []);
  noticeStatus = { state:'waiting' };
  assert.deepEqual((await request({ action:'notices' }, 'valid-member')).body, []);
  assert.deepEqual((await request({ action:'notices', uid:'member' }, 'valid-other')).body, []);
  assert.equal((await request({ action:'notices' })).code, 401);
});
