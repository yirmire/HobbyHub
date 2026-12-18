import test from 'node:test';
import assert from 'node:assert/strict';
import {weeklyDisclosure,createDemoDisclosureStore} from '../experiments/insights/demo-disclosure.mjs';
const periodEnd='2026-12-13',now=Date.parse('2026-12-14T03:00:00Z'),DAY=86400000;
const input=(eligible=50,members=25)=>({source:'synthetic',periodEnd,eligible,members});
test('weekly disclosure uses only coarse bands, never exact counts',()=>{
 const r=weeklyDisclosure(input(),now);
 assert.deepEqual(r,{version:1,source:'synthetic',periodEnd,metric:'weeklyActive',status:'available',lowerPercent:40,upperPercent:60});
 for(const [n,m] of [[29,14],[50,9],[50,41],[0,0]])assert.deepEqual(weeklyDisclosure(input(n,m),now),{version:1,source:'synthetic',periodEnd,metric:'weeklyActive',status:'suppressed'});
});
test('rejects filters, other sources, overlapping dates, incomplete or expired windows',()=>{
 for(const x of [{...input(),region:'RJ'},{...input(),source:'validated-aggregate'},{...input(),periodEnd:'2026-12-12'},{...input(),members:51},{...input(),eligible:1.5}])assert.throws(()=>weeklyDisclosure(x,now));
 assert.throws(()=>weeklyDisclosure(input(),now-1));
 assert.throws(()=>weeklyDisclosure(input(),now+7*DAY));
});
function setup(){
 const projectId='demo-hobbyhub-insights',data=new Map(),p='insightsFixturePolicies/',r='insightsFixtureReleases/'+periodEnd;let clock=now;
 data.set(p+'fixture-1',{active:true,insightsPublisher:true});
 data.set(p+'fixture-2',{active:true,insightsAdmin:true});
 const db={projectId,doc:key=>({key}),runTransaction:async fn=>fn({get:async ref=>({exists:data.has(ref.key),data:()=>data.get(ref.key)}),create:(ref,value)=>{if(data.has(ref.key))throw Error('exists');data.set(ref.key,value);}})};
 const store=createDemoDisclosureStore({db,projectId,emulatorHost:'127.0.0.1:8080',now:()=>clock});
 return {store,data,p,r,advance:()=>{clock+=7*DAY;}};
}
test('roles separated, immutable release, read revocation and expiry',async()=>{
 const {store,data,p,r,advance}=setup();
 assert.equal(await store.publish('fixture-2',input()),false);
 assert.equal(await store.publish('fixture-1',input()),true);
 assert.equal(await store.publish('fixture-1',input(50,35)),false);
 assert.equal(await store.read('fixture-1',periodEnd),null);
 assert.deepEqual(await store.read('fixture-2',periodEnd),weeklyDisclosure(input(),now));
 data.set(p+'fixture-2',{active:true,insightsAdmin:false});
 assert.equal(await store.read('fixture-2',periodEnd),null);
 data.set(p+'fixture-2',{active:true,insightsAdmin:true});
 data.set(r,{...data.get(r),members:25});assert.equal(await store.read('fixture-2',periodEnd),null);
 advance();await assert.rejects(()=>store.read('fixture-2',periodEnd));
});
