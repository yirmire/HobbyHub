import test from 'node:test';
import assert from 'node:assert/strict';
import {accountFromSelfLookup,validLiveEnrollmentPlan,createLiveEnrollmentService,createLiveEnrollmentStore,liveEnrollmentHandler} from '../functions/age-enrollment-live.mjs';
const day=86400000;
const noticeAt=Date.UTC(2027,0,1),newAccountAt=noticeAt+7*day,existingDeadline=noticeAt+30*day;
const plan={environment:'transition-enrollment-live',mode:'scheduled',planId:'fixture',noticeAt,newAccountAt,existingDeadline};
const account=(uid,createdAt,emailVerified=true)=>({uid,createdAt,emailVerified,active:true});
const previous=account('previous',noticeAt-day),newer=account('newer',newAccountAt);
function fixture(){
  let active=true,time=newAccountAt,currentPlan=plan,reads=0,writes=0;
  const rows=new Map();
  const store={environment:'transition-enrollment-live',transaction:async(uid,fn)=>{
    reads++;
    return fn({readPlan:async()=>currentPlan,readEnrollment:async()=>rows.get(uid)||null,
      createEnrollment:value=>{assert.equal(rows.has(uid),false);rows.set(uid,value);writes++;}});
  }};
  const service=createLiveEnrollmentService({store,enabled:()=>active,now:()=>time});
  return {service,store,rows,setPlan:p=>{currentPlan=p;},setTime:at=>{time=at;},enable:value=>{active=value;},counts:()=>({reads,writes})};
}
function response(){return {code:null,body:null,headers:{},set(k,v){this.headers[k]=v;return this;},status(n){this.code=n;return this;},json(body){this.body=body;return this;}};}
const req=(body={action:'ensure'},headers={authorization:'Bearer fixture','X-Firebase-AppCheck':'check'})=>({method:'POST',body,get:k=>headers[k]});

test('production runtime and database plan are independently off; no operations or identity lookups occur when disabled',async()=>{
  const f=fixture();let verifies=0,creates=0;
  const service=createLiveEnrollmentService({store:f.store});
  assert.deepEqual(await service(newer,'ensure'),{state:'off'});assert.deepEqual(f.counts(),{reads:0,writes:0});
  const handler=liveEnrollmentHandler({enabled:()=>false,verify:async()=>{verifies++;},serviceFor:()=>{creates++;}});
  const res=response();await handler(req(),res);
  assert.equal(res.code,200);assert.deepEqual(res.body,{state:'off'});assert.equal(res.headers['Cache-Control'],'private, no-store');
  assert.equal(verifies,0);assert.equal(creates,0);
  f.setPlan({environment:'transition-enrollment-live',mode:'off'});
  assert.deepEqual(await f.service(newer,'ensure'),{state:'off'});assert.equal(f.counts().writes,0);
  f.setPlan({...plan,environment:'transition-enrollment-test'});
  assert.equal((await f.service(newer,'ensure')).state,'unavailable');assert.equal(f.counts().writes,0);
  assert.equal(validLiveEnrollmentPlan({...plan,existingDeadline:newAccountAt}),false);
});

test('live enrollment uses exact trusted self-lookup metadata and never accepts client-created timestamps',()=>{
  const decoded={uid:'newer',auth_time:Math.floor(newAccountAt/1000),email_verified:true};
  const record={localId:'newer',createdAt:String(newAccountAt),emailVerified:true,validSince:String(decoded.auth_time)};
  assert.deepEqual(accountFromSelfLookup(decoded,record,newAccountAt),{uid:'newer',createdAt:newAccountAt,emailVerified:true});
  assert.equal(accountFromSelfLookup(decoded,{...record,localId:'other'},newAccountAt),null);
  assert.equal(accountFromSelfLookup(decoded,{...record,disabled:true},newAccountAt),null);
  assert.equal(accountFromSelfLookup(decoded,{...record,createdAt:String(newAccountAt+1)},newAccountAt),null);
  assert.equal(accountFromSelfLookup(decoded,{...record,createdAt:'invalid'},newAccountAt),null);
  assert.equal(accountFromSelfLookup(decoded,{...record,validSince:String(decoded.auth_time+1)},newAccountAt),null);
  assert.equal(accountFromSelfLookup(decoded,{...record,emailVerified:false},newAccountAt).emailVerified,false);
});

test('live service separates new accounts and existing grace and creates only a pending enrollment',async()=>{
  const f=fixture();
  assert.equal((await f.service(previous,'ensure')).required,false);
  assert.equal(f.rows.size,0);
  assert.equal((await f.service(newer,'status')).enrolled,false);
  const registered=await f.service(newer,'ensure');
  assert.equal(registered.enrolled,true);
  assert.equal(registered.required,true);
  assert.equal(f.rows.get(newer.uid).state,'awaiting-age');
  assert.doesNotMatch(JSON.stringify(f.rows.get(newer.uid)),/grant|sessionId|dateOfBirth|verified_adult/);
  await f.service(newer,'ensure');assert.equal(f.counts().writes,1);
  assert.equal((await f.service({...account('email',newAccountAt,false)},'ensure')).state,'confirm-email');
  assert.equal((await f.service({...account('closed',newAccountAt),active:false},'ensure')).state,'unavailable');
  assert.equal(f.counts().writes,1);
  assert.equal((await f.service(previous,'voluntary')).enrolled,true);
  assert.equal(f.rows.get(previous.uid).source,'voluntary');
  f.setTime(existingDeadline);
  assert.equal((await f.service(previous,'ensure')).required,true);assert.equal(f.counts().writes,2);
  f.setPlan({...plan,planId:'different'});
  assert.equal((await f.service(newer,'ensure')).state,'review');assert.equal(f.counts().writes,2);
});

test('handler uses authenticated and app-checked identity only and rejects forged request fields',async()=>{
  const f=fixture();let identity=newer,verified=0;
  const handler=liveEnrollmentHandler({enabled:()=>true,verify:async(token,check)=>{verified++;assert.equal(token,'fixture');assert.equal(check,'check');return identity;},serviceFor:()=>f.service});
  for(const body of [{action:'ensure',uid:'previous'},{action:'ensure',createdAt:noticeAt},{action:'ensure',grant:true}]){
    const res=response();await handler(req(body),res);assert.equal(res.code,400);
  }
  const missing=response();await handler(req({action:'ensure'},{authorization:'Bearer fixture'}),missing);assert.equal(missing.code,403);
  assert.equal(verified,0);
  identity={...newer,active:false};const blocked=response();await handler(req(),blocked);assert.equal(blocked.code,403);
  identity=newer;const res=response();await handler(req(),res);assert.equal(res.code,200);assert.equal(res.body.enrolled,true);
  assert.equal(f.rows.has('previous'),false);assert.equal(f.rows.has('newer'),true);
});

test('production store rejects every database except the dedicated enrollment database',async()=>{
  const paths=[],rows=new Map();
  const ref=path=>({path,collection:name=>({doc:id=>ref(path+'/'+name+'/'+id)})});
  const db={databaseId:'hobbyhub-age-enrollment',collection:name=>({doc:id=>ref(name+'/'+id)}),
    runTransaction:async fn=>fn({get:async r=>{paths.push(r.path);return {data:()=>rows.get(r.path)};},create:(r,value)=>{paths.push(r.path);rows.set(r.path,value);}})};
  for(const databaseId of ['(default)','hobbyhub-age-live','hobbyhub-age-test','hobbyhub-now-pilot'])
    assert.throws(()=>createLiveEnrollmentStore({...db,databaseId},'hubbyhub-98c71'));
  assert.throws(()=>createLiveEnrollmentStore(db,'other'));
  const root='artifacts/hubbyhub-98c71/';
  rows.set(root+'ageEnrollmentConfig/rollout',plan);
  const service=createLiveEnrollmentService({store:createLiveEnrollmentStore(db,'hubbyhub-98c71'),enabled:()=>true,now:()=>newAccountAt});
  assert.equal((await service(newer,'ensure')).enrolled,true);
  assert.ok(paths.every(path=>path===root+'ageEnrollmentConfig/rollout'||path===root+'ageEnrollments/newer'));
});
