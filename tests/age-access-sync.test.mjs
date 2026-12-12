import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgeGrantSynchronizer} from '../functions/age-access-sync.mjs';
const root='artifacts/hubbyhub-98c71/';
let now=Date.UTC(2026,11,11,12);
const grant={issuer:'kai-live',ageBand:'18+',checkedAt:now,validUntil:now+86400000};
const source={environment:'live',uid:'pilot',referenceKind:'session',state:'verified_adult_live',grant,referenceId:'private-provider-fixture'};
function db(databaseId){
  const rows=new Map();
  let readTime={seconds:1,nanoseconds:0};
  const ref=path=>({path,collection:name=>({doc:id=>ref(path+'/'+name+'/'+id)}),
    get:async()=>({exists:rows.has(path),data:()=>rows.get(path),readTime})});
  return {databaseId,rows,setReadTime:(seconds,nanoseconds=0)=>{readTime={seconds,nanoseconds};},
    collection:name=>({doc:id=>ref(name+'/'+id)}),
    runTransaction:async fn=>fn({get:r=>r.get(),set:(r,value)=>rows.set(r.path,value)})};
}
test('only isolated Live source and correct pilot can synchronize a grant',async()=>{
  const live=db('hobbyhub-age-live'),social=db('(default)');
  assert.throws(()=>createAgeGrantSynchronizer(db('hobbyhub-age-test'),social,{permitted:()=>true}));
  assert.throws(()=>createAgeGrantSynchronizer(live,db('hobbyhub-age-test'),{permitted:()=>true}));
  live.rows.set(root+'ageAssuranceLive/pilot',source);
  const sync=createAgeGrantSynchronizer(live,social,{permitted:uid=>uid==='pilot',now:()=>now});
  assert.equal(await sync('visitor'),'ignored');
  assert.equal(await sync('bad/path'),'ignored');
  assert.equal(await sync('pilot'),'mirrored');
  assert.deepEqual(social.rows.get(root+'ageAccessGrants/pilot'),grant);
  assert.doesNotMatch(JSON.stringify([...social.rows.values()]),/private-provider-fixture/);
  assert.equal(await sync('pilot'),'stale');
});
test('older observations, test records, missing source, expiry and closure cannot authorize',async()=>{
  const live=db('hobbyhub-age-live'),social=db('(default)');
  const sync=createAgeGrantSynchronizer(live,social,{permitted:()=>true,now:()=>now});
  live.rows.set(root+'ageAssuranceLive/pilot',source);
  live.setReadTime(5);
  assert.equal(await sync('pilot'),'mirrored');
  live.rows.set(root+'ageAssuranceLive/pilot',{...source,state:'not_confirmed'});
  live.setReadTime(6);
  assert.equal(await sync('pilot'),'revoked');
  live.rows.set(root+'ageAssuranceLive/pilot',source);
  live.setReadTime(5,10);
  assert.equal(await sync('pilot'),'stale');
  assert.deepEqual(social.rows.get(root+'ageAccessGrants/pilot'),{state:'revoked'});
  live.setReadTime(7);
  live.rows.set(root+'ageAssuranceLive/pilot',{...source,environment:'test'});
  assert.equal(await sync('pilot'),'revoked');
  live.setReadTime(8);
  live.rows.delete(root+'ageAssuranceLive/pilot');
  assert.equal(await sync('pilot'),'revoked');
  live.setReadTime(9);
  live.rows.set(root+'ageAssuranceLive/pilot',source);
  social.rows.set(root+'closedAccounts/pilot',{});
  assert.equal(await sync('pilot'),'revoked');
  social.rows.delete(root+'closedAccounts/pilot');
  live.setReadTime(10);
  now=grant.validUntil;
  assert.equal(await sync('pilot'),'revoked');
});
