import test from 'node:test';
import assert from 'node:assert/strict';
import {createKaiLiveApi,evaluateLiveAdult,validLiveAdultGrant,createLiveAgeStore,createLiveAgeService,kaiAgeLiveHandler} from '../functions/kai-age-live.mjs';
const origin='https://kai-api.k-id.com/api/v1/';
const id='b1a6482d-5242-4b4a-aa88-3fa52595a672';
const binding={environment:'live',uid:'adult-fixture',referenceKind:'session',referenceId:id};
const date=Date.UTC(2026,11,11,12);
const adult={sessionId:id,status:'ACTIVE',jurisdiction:'BR',ageStatus:'LEGAL_ADULT',ageVerification:{verifiedAge:35},dateOfBirth:'1991-12-11'};

test('live adapter rejects test keys and test or arbitrary domains before a request',()=>{
  let calls=0;
  const fetcher=()=>{calls++;};
  assert.throws(()=>createKaiLiveApi('kgs_test_fixture',origin,fetcher));
  assert.throws(()=>createKaiLiveApi('kgs_live_fixture','https://kai-api.test.k-id.com/api/v1/',fetcher));
  assert.throws(()=>createKaiLiveApi('kgs_live_fixture','https://example.test/',fetcher));
  assert.equal(calls,0);
});

test('live API sends only the needed claim token or previously bound reference',async()=>{
  const calls=[];
  const api=createKaiLiveApi('kgs_live_fixture',origin,async(url,options)=>{
    calls.push([url,options]);return {ok:true,status:200,json:async()=>adult};
  });
  await api.claim('fixture');
  await api.session(id);
  await api.challenge(id);
  await api.revokeSession(id);
  assert.equal(calls[0][0].href,origin+'client/claim');
  assert.deepEqual(JSON.parse(calls[0][1].body),{claimToken:'fixture'});
  assert.equal(calls[1][0].searchParams.get('sessionId'),id);
  assert.equal(calls[2][0].searchParams.get('challengeId'),id);
  assert.deepEqual(JSON.parse(calls[3][1].body),{sessionId:id});
  assert.ok(calls.every(([url,options])=>url.origin==='https://kai-api.k-id.com'&&options.redirect==='error'));
});

test('only direct adult proof in the live environment yields a minimal expiring grant',async()=>{
  const api={mode:'live',session:async()=>adult};
  assert.deepEqual(await evaluateLiveAdult(api,{...binding,environment:'test'},date),{state:'not_confirmed'});
  assert.deepEqual(await evaluateLiveAdult({...api,mode:'test'},binding,date),{state:'not_confirmed'});
  const result=await evaluateLiveAdult(api,binding,date);
  assert.equal(result.state,'verified_adult_live');
  assert.deepEqual(Object.keys(result.grant).sort(),['ageBand','checkedAt','issuer','validUntil']);
  assert.doesNotMatch(JSON.stringify(result),/verifiedAge|dateOfBirth|1991|sessionId|adult-fixture/);
  assert.equal(validLiveAdultGrant(result.grant,date),true);
  assert.equal(validLiveAdultGrant(result.grant,result.grant.validUntil),false);
  assert.equal(validLiveAdultGrant({...result.grant,issuer:'kai-test'},date),false);
  assert.equal(validLiveAdultGrant({...result.grant,validUntil:result.grant.validUntil+1},date),false);
  assert.equal(validLiveAdultGrant({...result.grant,checkedAt:date+1},date),false);
});

test('minor, mismatched identity, missing, revoked or unconfirmed sessions have no grant',async()=>{
  for(const session of [null,{...adult,status:'REVOKED'},{...adult,ageStatus:'DIGITAL_YOUTH'},
    {...adult,ageVerification:{verifiedAge:17}},{...adult,ageVerification:undefined},
    {...adult,jurisdiction:'US-CA'},{...adult,sessionId:'ae6d4729-af32-42ea-8ef2-ff46c7664802'}]){
    assert.deepEqual(await evaluateLiveAdult({mode:'live',session:async()=>session},binding,date),{state:'not_confirmed'});
  }
  await assert.rejects(evaluateLiveAdult({mode:'live',session:async()=>{throw new Error('provider offline');}},binding,date));
});
test('live provider missing session is treated as an unconfirmed result',async()=>{
  const api=createKaiLiveApi('kgs_live_fixture',origin,async()=>({ok:false,status:400,json:async()=>({error:'NOT_FOUND'})}));
  assert.deepEqual(await evaluateLiveAdult(api,binding,date),{state:'not_confirmed'});
});

function memoryDb(databaseId){
  const rows=new Map();
  const ref=path=>({path,collection:name=>({doc:x=>ref(path+'/'+name+'/'+x)}),get:async()=>({data:()=>rows.get(path)})});
  return {databaseId,rows,collection:name=>({doc:id=>ref(name+'/'+id)}),
    runTransaction:async fn=>fn({get:r=>r.get(),create:(r,data)=>{assert.equal(rows.has(r.path),false);rows.set(r.path,data);},set:(r,data)=>rows.set(r.path,data)})};
}
test('live records cannot initialize against the pilot or social database',()=>{
  for(const databaseId of ['hobbyhub-age-test','(default)','hobbyhub-now-pilot']){
    assert.throws(()=>createLiveAgeStore(memoryDb(databaseId),'hubbyhub-98c71'));
  }
  assert.throws(()=>createLiveAgeService({mode:'test'},{environment:'live'}));
  assert.throws(()=>createLiveAgeService({mode:'live'},{environment:'test'}));
});
test('live claims bind a single account and confirmed sessions are rechecked without retaining exact age',async()=>{
  const db=memoryDb('hobbyhub-age-live');
  const store=createLiveAgeStore(db,'hubbyhub-98c71');
  const cid='ae6d4729-af32-42ea-8ef2-ff46c7664802';
  let challenge={status:'PENDING'},session=adult;
  const api={mode:'live',claim:async()=>({type:'challenge',status:'PENDING',challengeId:cid}),challenge:async()=>challenge,session:async()=>session};
  const service=createLiveAgeService(api,store,()=>date);
  assert.deepEqual(await service.status('first'),{state:'not_started'});
  assert.deepEqual(await service.claim('first','fixture'),{state:'pending',resumeChallengeId:cid});
  assert.deepEqual(await service.claim('second','fixture'),{state:'retry'});
  challenge={status:'PASS',sessionId:id};
  assert.equal((await service.status('first')).state,'verified_adult_live');
  assert.equal(validLiveAdultGrant((await store.read('first')).grant,date),true);
  assert.doesNotMatch(JSON.stringify([...db.rows.values()]),/dateOfBirth|verifiedAge|1991|fixture/);
  session=null;
  assert.deepEqual(await service.status('first'),{state:'not_confirmed'});
  assert.equal((await store.read('first')).grant,undefined);
});

test('the Live HTTPS handler only accepts the pilot and never exposes the grant or provider session',async()=>{
  const calls=[];
  const handler=kaiAgeLiveHandler({
    verify:async token=>({uid:token,email_verified:token!=='unverified'}),
    permitted:uid=>uid==='pilot'||uid==='unverified',
    serviceFor:()=>({
      status:async uid=>{calls.push(uid);return {state:'verified_adult_live',grant:{issuer:'kai-live'},sessionId:id};},
      claim:async(uid,token)=>{calls.push([uid,token]);return {state:'pending',resumeChallengeId:id};}
    })
  });
  async function request(body,bearer,method='POST'){
    const res={set(){return this;},status(code){this.code=code;return this;},json(value){this.body=value;return this;}};
    await handler({method,body,get:()=>bearer&&'Bearer '+bearer},res);return res;
  }
  assert.equal((await request({action:'status'})).code,401);
  assert.equal((await request({action:'status'},'visitor')).code,403);
  assert.equal((await request({action:'status'},'unverified')).code,403);
  assert.equal((await request({action:'claim',claimToken:'x',uid:'other'},'pilot')).code,400);
  assert.equal((await request({action:'claim',sessionId:id},'pilot')).code,400);
  assert.equal((await request({action:'start-new'},'pilot')).code,400);
  assert.deepEqual((await request({action:'status'},'pilot')).body,{state:'verified_adult_live'});
  assert.deepEqual((await request({action:'claim',claimToken:'x'},'pilot')).body,{state:'pending',challengeId:id});
  assert.deepEqual(calls,['pilot',['pilot','x']]);
});
