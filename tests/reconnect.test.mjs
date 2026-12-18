import test from 'node:test';
import assert from 'node:assert/strict';
import {reconnectSlot,createReconnectRunner,reconnectFirestorePorts} from '../functions/reconnect.mjs';
const tue=Date.parse('2026-12-22T21:00:00Z'),thu=Date.parse('2026-12-24T21:00:00Z'),token='a'.repeat(40);
function fixture(){
 let now=tue,enabled=true,eligible=true,devices=[token],uids=['fixture-1'],sent=[],claims=new Set();
 const ports={config:async()=>({enabled,uids}),eligible:async()=>eligible,devices:async()=>devices,claim:async(uid,slot)=>{const key=uid+slot;if(claims.has(key))return false;claims.add(key);return true;},send:async payload=>{sent.push(payload);return {successCount:1};}};
 return {ports,run:createReconnectRunner({ports,clock:()=>now}),sent,claims,setNow:v=>now=v,setEnabled:v=>enabled=v,setEligible:v=>eligible=v,setDevices:v=>devices=v,setUids:v=>uids=v};
}
test('only Tuesday and Thursday between 18:00 and 18:29 Brasilia',()=>{
 assert.equal(reconnectSlot(tue)?.id,'2026-12-22');assert.equal(reconnectSlot(thu)?.id,'2026-12-24');
 for(const n of [tue-1,tue+30*60000,tue+86400000,NaN])assert.equal(reconnectSlot(n),null);
});
test('disabled, oversized, absent consent and missing devices never send',async()=>{
 const f=fixture();f.setEnabled(false);await f.run();f.setEnabled(true);f.setUids(Array.from({length:21},(_,i)=>'fixture-'+i));await f.run();f.setUids(['fixture-1']);f.setEligible(false);await f.run();f.setEligible(true);f.setDevices([]);await f.run();assert.equal(f.sent.length,0);assert.equal(f.claims.size,0);
});
test('at most one attempt per member per slot, even concurrent runs; generic payload',async()=>{
 const f=fixture();await Promise.all([f.run(),f.run()]);await f.run();assert.equal(f.sent.length,1);assert.equal(f.sent[0].webpush.headers.TTL,'900');assert.deepEqual(f.sent[0].tokens,[token]);assert.equal(Object.hasOwn(f.sent[0],'data'),false);
 f.setNow(thu);await f.run();assert.equal(f.sent.length,2);
});
test('revocation or removal of device after claim suppresses delivery',async()=>{
 for(const revoke of ['consent','device','config']){
  const f=fixture(),claim=f.ports.claim;
  f.ports.claim=async(...args)=>{const result=await claim(...args);if(revoke==='consent')f.setEligible(false);if(revoke==='device')f.setDevices([]);if(revoke==='config')f.setEnabled(false);return result;};
  await f.run();assert.equal(f.sent.length,0);assert.equal(f.claims.size,1);
 }
});
test('ambiguous transport failure is not retried',async()=>{
 const f=fixture();let attempts=0;f.ports.send=async()=>{attempts++;throw Error('transport');};
 assert.equal((await f.run()).failed,1);await f.run();assert.equal(attempts,1);
});
test('Firestore admission requires explicit opt-in and current adult grant',async()=>{
 let settings={},grant={issuer:'kai-live',ageBand:'18+',checkedAt:tue-1000,validUntil:tue-1000+86400000},closed=false,protectedAge=false;
 const db={collection:()=>({doc:()=>({})}),doc:path=>path,getAll:async()=>[{data:()=>settings},{data:()=>grant},{exists:closed},{exists:protectedAge}]};
 const ports=reconnectFirestorePorts({db,projectId:'demo-reconnect',accountFor:async uid=>({uid,emailVerified:true,disabled:false}),config:async()=>({enabled:false}),send:async()=>{},clock:()=>tue});
 assert.equal(await ports.eligible('fixture-1'),false);settings={pushReconnect:true};assert.equal(await ports.eligible('fixture-1'),true);
 closed=true;assert.equal(await ports.eligible('fixture-1'),false);closed=false;protectedAge=true;assert.equal(await ports.eligible('fixture-1'),false);protectedAge=false;grant=null;assert.equal(await ports.eligible('fixture-1'),false);
});

test('window ending during last device read suppresses send',async()=>{
 const f=fixture(),read=f.ports.devices;let count=0;f.ports.devices=async uid=>{const result=await read(uid);if(++count===2)f.setNow(tue+30*60000);return result;};
 await f.run();assert.equal(f.sent.length,0);
});
test('invalid expanded pilot after claim is rejected',async()=>{
 const f=fixture(),claim=f.ports.claim;f.ports.claim=async(...args)=>{const result=await claim(...args);f.setUids(['fixture-1',...Array.from({length:20},(_,i)=>'extra-'+i)]);return result;};
 await f.run();assert.equal(f.sent.length,0);
});

test('open reminders use consent discovery beyond the pilot cap and revalidate each recipient',async()=>{
 const f=fixture();
 const members=Array.from({length:25},(_,i)=>'member-'+i);
 f.ports.config=async()=>({enabled:true,audience:'opted-in'});
 f.ports.optedIn=async function*(){yield* members;};
 f.ports.eligible=async uid=>uid!=='member-3';
 assert.equal((await f.run()).sent,24);
 assert.equal((await f.run()).sent,0);
 assert.equal(f.claims.size,24);
});
