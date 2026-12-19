import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoStore,createDemoInsightsService,DEMO_PROJECT,RETENTION_DAYS} from '../experiments/insights/demo-store.mjs';
const now=Date.parse('2026-12-17T02:59:59Z'),DAY=86400000;
function setup(){
 const data=new Map(),ops={reads:0,writes:0};let queue=Promise.resolve(),clock=now,app=true,active=true,verified=true,uid='fixture-1',fail=false;
 const path='insightsFixturePolicies/'+uid;
 data.set(path,{pilot:true,socialAllowed:true,active:true,adultVerified:true,insightsAdmin:false});
 const snap=key=>({exists:data.has(key),data:()=>data.get(key)});
 const db={projectId:DEMO_PROJECT,doc:key=>({key,get:async()=>{ops.reads++;return snap(key);}}),runTransaction:fn=>{
  const result=queue.then(async()=>{if(fail)throw Error('fixture');const staged=new Map();
   const out=await fn({get:async ref=>{ops.reads++;return snap(ref.key);},create:(ref,val)=>{if(data.has(ref.key)||staged.has(ref.key))throw Error('duplicate');staged.set(ref.key,val);}});
   for(const [k,v] of staged){data.set(k,v);ops.writes++;}return out;});
  queue=result.catch(()=>{});return result;
 }};
 const store=createDemoStore({db,projectId:DEMO_PROJECT,emulatorHost:'127.0.0.1:8080'});
 const service=createDemoInsightsService({store,verifyAppCheck:async()=>app,verifyIdentity:async()=>({uid,active,emailVerified:verified}),now:()=>clock});
 const cred={idToken:'fixture-token',appCheckToken:'fixture-app'};
 return {data,ops,path,db,store,service,cred,change:(key,v)=>{if(key==='clock')clock=v;if(key==='app')app=v;if(key==='active')active=v;if(key==='verified')verified=v;if(key==='uid')uid=v;if(key==='fail')fail=v;}};
}
test('rejects production project and non-loopback emulator',()=>{
 const {db}=setup();
 for(const [projectId,emulatorHost] of [['real-project','127.0.0.1:8080'],[DEMO_PROJECT,'example.test:8080'],[DEMO_PROJECT,undefined]])assert.throws(()=>createDemoStore({db,projectId,emulatorHost}));
 assert.throws(()=>createDemoStore({db:{...db,projectId:'other'},projectId:DEMO_PROJECT,emulatorHost:'127.0.0.1:8080'}));
});
test('concurrent daily accesses write once; next Brasília day creates new record',async()=>{
 const f=setup();
 const results=await Promise.all(Array.from({length:10},()=>f.service.recordAccess(f.cred,{})));
 assert.ok(results.every(r=>r.status===204));assert.equal(f.ops.writes,1);
 const item=f.data.get('insightsFixtureDaily/fixture-1_2026-12-16');
 assert.deepEqual(Object.keys(item).sort(),['day','expiresAt']);assert.equal(item.expiresAt.getTime(),now+RETENTION_DAYS*DAY);
 f.change('clock',now+1000);assert.equal((await f.service.recordAccess(f.cred,{})).status,204);
 assert.equal(f.ops.writes,2);assert.ok(f.data.has('insightsFixtureDaily/fixture-1_2026-12-17'));
});
test('identity, app check and client field rejection fail without writes',async()=>{
 const f=setup();
 assert.equal((await f.service.recordAccess(f.cred,{uid:'fixture-2'})).status,400);
 assert.equal((await f.service.recordAccess(f.cred,{timestamp:now})).status,400);
 assert.equal((await f.service.recordAccess({},{})).status,403);
 for(const key of ['app','active','verified']){f.change(key,false);assert.equal((await f.service.recordAccess(f.cred,{})).status,403);f.change(key,true);}
 f.change('uid','real-member');assert.equal((await f.service.recordAccess(f.cred,{})).status,403);assert.equal(f.ops.writes,0);
});
test('revocation and policy absence deny even after a successful record',async()=>{
 const f=setup();assert.equal((await f.service.recordAccess(f.cred,{})).status,204);
 for(const key of ['pilot','socialAllowed','active','adultVerified']){
  const prev=f.data.get(f.path);f.data.set(f.path,{...prev,[key]:false});
  assert.equal((await f.service.recordAccess(f.cred,{})).status,403);f.data.set(f.path,prev);
 }
 f.data.delete(f.path);assert.equal((await f.service.recordAccess(f.cred,{})).status,403);assert.equal(f.ops.writes,1);
});
test('admin report permission is separate and revocable',async()=>{
 const f=setup();assert.equal((await f.service.authorizeReport(f.cred,{})).status,403);
 f.data.set(f.path,{...f.data.get(f.path),insightsAdmin:true});assert.equal((await f.service.authorizeReport(f.cred,{})).status,204);
 f.data.set(f.path,{...f.data.get(f.path),active:false});assert.equal((await f.service.authorizeReport(f.cred,{})).status,403);
 assert.equal(f.ops.writes,0);
});
test('storage error fails closed',async()=>{
 const f=setup();f.change('fail',true);assert.equal((await f.service.recordAccess(f.cred,{})).status,503);assert.equal(f.ops.writes,0);
});
