import test from 'node:test';
import assert from 'node:assert/strict';
import {pilotMember,createPilotEnrollmentService} from '../functions/age-enrollment-pilot.mjs';

test('pilot requires exactly two distinct configured accounts',()=>{
  for(const members of ['','one','one,one','one,two,three','one,../two'])assert.equal(pilotMember('one',members),false);
  assert.equal(pilotMember('other','one,two'),false);
  assert.equal(pilotMember('two','one,two'),true);
});

test('voluntary enrollment is isolated, idempotent, revalidated and time limited',async()=>{
  let saved,writes=0,now=Date.parse('2026-12-14T12:00Z');
  const ref={get:async()=>({data:()=>saved})};
  const root={collection:name=>{assert.equal(name,'ageEnrollmentPilot');return {doc:()=>ref}}};
  const db={databaseId:'hobbyhub-age-enrollment',collection:()=>({doc:()=>root}),
    runTransaction:work=>work({get:r=>r.get(),create:(r,entry)=>{writes++;saved=entry;}})};
  const service=createPilotEnrollmentService(db,'one,two',()=>now);
  const account={uid:'one',active:true,emailVerified:true,createdAt:1000};
  for(const change of [{uid:'other'},{active:false},{emailVerified:false},{createdAt:now}]){
    assert.equal((await service({...account,...change},'voluntary')).state,'unavailable');
  }
  await service(account,'status');assert.equal(writes,0);
  for(let i=0;i<2;i++)assert.deepEqual(await service(account,'voluntary'),{state:'pilot_enrolled'});
  assert.equal(writes,1);
  saved.uid='two';
  assert.equal((await service(account,'voluntary')).state,'review');
  now=Date.parse('2027-01-11T12:00Z');
  assert.equal((await service(account,'voluntary')).state,'unavailable');
});
