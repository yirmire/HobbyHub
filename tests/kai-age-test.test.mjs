import test from 'node:test';
import assert from 'node:assert/strict';
import { createKaiTestApi, createAgeTestService, createAgeTestStore, kaiAgeTestHandler } from '../functions/kai-age-test.mjs';

const sessionId = 'b1a6482d-5242-4b4a-aa88-3fa52595a672';
const challengeId = 'ae6d4729-af32-42ea-8ef2-ff46c7664802';

function memoryDatabase() {
  const records = new Map();
  const ref = path => ({
    path,
    collection: name => ({ doc: id => ref(path + '/' + name + '/' + id) }),
    get: async () => ({ data: () => records.get(path) })
  });
  return {
    records,
    collection: name => ({ doc: id => ref(name + '/' + id) }),
    runTransaction: work => work({
      get: target => target.get(),
      create: (target, data) => {
        assert.equal(records.has(target.path), false);
        records.set(target.path, data);
      },
      set: (target, data) => records.set(target.path, data)
    })
  };
}

test('the Kai API exchanges an opaque token only with the test server', async () => {
  const calls = [];
  assert.throws(() => createKaiTestApi('kgs_live_fixture'), /test key unavailable/);
  const api = createKaiTestApi('kgs_test_fixture', async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 200, json: async () => ({ status: 'PASS', sessionId }) };
  });
  await api.claim('one-time-fixture');
  await api.session(sessionId);
  assert.equal(calls[0].url.href, 'https://kai-api.test.k-id.com/api/v1/client/claim');
  assert.deepEqual(JSON.parse(calls[0].init.body), { claimToken: 'one-time-fixture' });
  assert.equal(calls[0].init.headers.Authorization, 'Bearer kgs_test_fixture');
  assert.equal(calls[0].init.redirect, 'error');
  assert.equal(calls[1].url.searchParams.get('sessionId'), sessionId);
});

test('a session remains pending until server confirmation and never exposes verification evidence', async () => {
  const db = memoryDatabase();
  const store = createAgeTestStore(db, 'project');
  let challenge = { status: 'PENDING' };
  let session = { sessionId, status: 'ACTIVE', ageStatus: 'LEGAL_ADULT', jurisdiction: 'BR',
    dateOfBirth: '1990-01-01', ageVerification: { verifiedAge: 35, verifiedDob: '1990-01-01' } };
  const api = {
    claim: async () => ({ type: 'challenge', status: 'PENDING', challengeId }),
    challenge: async () => challenge,
    session: async () => session
  };
  const service = createAgeTestService(api, store);
  assert.deepEqual(await service.status('adult'), { state: 'not_started' });
  assert.deepEqual(await service.claim('adult', 'one-time-fixture'), { state: 'pending' });
  assert.deepEqual(await service.claim('other', 'another-token'), { state: 'retry' });
  challenge = { status: 'PASS', sessionId, approverEmail: 'fixture@example.test' };
  assert.deepEqual(await service.status('adult'), { state: 'verified_adult_test' });
  assert.equal((await store.read('adult')).referenceId, sessionId);
  assert.deepEqual(Object.keys(await store.read('adult')).sort(),
    ['checkedAt', 'referenceId', 'referenceKind', 'state', 'version']);
  assert.doesNotMatch(JSON.stringify([...db.records.values()]), /verifiedAge|verifiedDob|dateOfBirth|approverEmail|one-time-fixture|fixture@example/);
  session = { ...session, ageVerification: undefined };
  assert.deepEqual(await service.status('adult'), { state: 'not_confirmed' });
  session = { ...session, ageVerification: { verifiedAge: 17 } };
  assert.deepEqual(await service.status('adult'), { state: 'not_confirmed' });
  session = { ...session, ageVerification: { verifiedAge: 18 }, status: 'REVOKED' };
  assert.deepEqual(await service.status('adult'), { state: 'not_confirmed' });
});

test('the pilot only accepts an authenticated listed account and an actual claim token', async () => {
  const calls = [];
  const handle = kaiAgeTestHandler({
    verify: async token => ({ uid: token, email_verified: token !== 'unverified' }),
    permitted: uid => uid === 'pilot' || uid === 'unverified',
    serviceFor: () => ({ claim: async (...args) => { calls.push(args); return { state: 'pending' }; } })
  });
  async function request(body, bearer, method = 'POST') {
    const res = { set(){ return this; }, status(code){ this.code=code; return this; }, json(value){ this.body=value; return this; } };
    await handle({ method, body, get: () => bearer && 'Bearer ' + bearer }, res);
    return res;
  }
  const body = { action: 'claim', claimToken: 'fixture' };
  assert.equal((await request(body)).code, 401);
  assert.equal((await request(body, 'visitor')).code, 403);
  assert.equal((await request(body, 'unverified')).code, 403);
  assert.equal((await request({action:'start-new'}, 'visitor')).code,403);
  assert.equal((await request({action:'start-new',uid:'other'}, 'pilot')).code,400);
  assert.equal((await request({ ...body, uid: 'someone-else' }, 'pilot')).code, 400);
  assert.equal((await request({ action: 'claim', age: 50 }, 'pilot')).code, 400);
  assert.equal((await request(body, 'pilot', 'GET')).code, 405);
  assert.deepEqual((await request(body, 'pilot')).body, { state: 'pending' });
  assert.deepEqual(calls, [['pilot', 'fixture']]);
});

test('an outdated result cannot replace a newer account binding', async () => {
  const store = createAgeTestStore(memoryDatabase(), 'project');
  const next = { referenceKind: 'session', referenceId: sessionId, state: 'pending' };
  const initial = await store.transition('pilot', null, next);
  assert.equal(await store.transition('other', null, next), null);
  const replacement = await store.transition('pilot', initial,
    { referenceKind: 'challenge', referenceId: challengeId, state: 'pending' });
  assert.equal(await store.transition('pilot', initial, { ...next, state: 'verified_adult_test' }), null);
  assert.equal((await store.read('pilot')).version, replacement.version);
});

test('diagnostics distinguish server stages without exposing private data', async () => {
  const reports = [];
  const handler = kaiAgeTestHandler({
    verify: async () => ({uid:'pilot',email_verified:true}),
    permitted: () => true,
    serviceFor: () => ({status: async () => {throw Object.assign(new Error('private fixture'),{code:7});}}),
    reportError: detail => reports.push(detail)
  });
  const res = {set(){return this;},status(code){this.code=code;return this;},json(body){this.body=body;return this;}};
  await handler({method:'POST',body:{action:'status'},get:()=> 'Bearer test'},res);
  assert.equal(res.code,503);
  assert.deepEqual(reports,[{phase:'status-service',code:'grpc-7'}]);
  assert.doesNotMatch(JSON.stringify(res),/private fixture/);
});

test('a new simulated attempt archives the previous adult result but cannot inherit it', async () => {
  const db=memoryDatabase();
  const store=createAgeTestStore(db,'project');
  let calls=0;
  let currentSession={sessionId,status:'ACTIVE',ageStatus:'LEGAL_ADULT',jurisdiction:'BR',ageVerification:{verifiedAge:30}};
  const api={
    claim:async()=>{calls++;return {type:'session',status:'PASS',sessionId};},
    session:async()=>currentSession
  };
  const service=createAgeTestService(api,store);
  assert.equal((await service.claim('pilot','adult-token')).state,'verified_adult_test');
  const old=await store.read('pilot');
  const next=await service.startNew('pilot');
  assert.equal(next.state,'not_started');
  assert.match(next.attemptId,/^[a-f0-9-]{36}$/);
  assert.deepEqual(await service.status('pilot'),next);
  assert.deepEqual(db.records.get('artifacts/project/ageAssuranceTests/pilot/previousAttempts/'+old.version),old);
  // A prohibited simulation supplies no claim token. Refreshing cannot recover
  // the prior adult state, and stale or reused claims cannot authorize it.
  assert.equal((await service.claim('pilot','stale-token')).state,'retry');
  assert.equal(calls,1);
  assert.equal((await service.claim('pilot','reused-reference',next.attemptId)).state,'retry');
  assert.equal((await service.status('pilot')).state,'not_started');
  assert.equal((await service.status('other')).state,'not_started');
});

test('a failed or interrupted challenge does not confer adult verification', async () => {
  const store=createAgeTestStore(memoryDatabase(),'project');
  let challenge={status:'PENDING'};
  const service=createAgeTestService({
    claim:async()=>({type:'challenge',status:'PENDING',challengeId}),
    challenge:async()=>challenge,
    session:async()=>{throw new Error('No session should be read');}
  },store);
  const attempt=await service.startNew('pilot');
  assert.equal((await service.claim('pilot','fixture',attempt.attemptId)).state,'pending');
  challenge={status:'FAIL'};
  assert.equal((await service.status('pilot')).state,'not_confirmed');
  const fresh=await service.startNew('pilot');
  assert.equal(fresh.state,'not_started');
  assert.notEqual(fresh.attemptId,attempt.attemptId);
  assert.equal((await service.claim('pilot','expired-fixture',attempt.attemptId)).state,'retry');
  assert.equal((await service.status('pilot')).state,'not_started');
});
