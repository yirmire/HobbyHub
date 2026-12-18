import test from 'node:test';
import assert from 'node:assert/strict';
import {createNowAdultAdmission,validateNowNotice} from '../functions/hobbyhub-now-admission.mjs';
const now=Date.parse('2026-12-18T12:00:00Z'),DAY=86400000;
const valid={issuer:'kai-live',ageBand:'18+',checkedAt:now-1,validUntil:now-1+DAY};
test('Now requires explicit allowlist, live proof, active verified account and absence of protection/closure',async()=>{
 let allowed=true,grant=valid,closed=false,protectedAge=false,account={uid:'fixture-1',emailVerified:true,disabled:false},reads=0;
 const admit=createNowAdultAdmission({accessDb:{doc:p=>p,getAll:async()=>{reads++;return [{data:()=>grant},{exists:closed},{exists:protectedAge}];}},projectId:'demo-now',allowed:()=>allowed,accountFor:async()=>account,clock:()=>now});
 assert.equal(await admit('fixture-1'),true);
 allowed=false;const before=reads;assert.equal(await admit('fixture-1'),false);assert.equal(reads,before);allowed=true;
 for(const invalid of [null,{...valid,ageBand:'13-17'},{...valid,issuer:'test'},{...valid,checkedAt:now-DAY,validUntil:now},{...valid,extra:true}]){grant=invalid;assert.equal(await admit('fixture-1'),false);}
 grant=valid;closed=true;assert.equal(await admit('fixture-1'),false);closed=false;protectedAge=true;assert.equal(await admit('fixture-1'),false);protectedAge=false;
 for(const invalid of [null,{...account,uid:'fixture-2'},{...account,emailVerified:false},{...account,disabled:true}]){const original=account;account=invalid;assert.equal(await admit('fixture-1'),false);account=original;}
 assert.equal(await admit('../fixture'),false);
});
test('notice is disclosed only for current mutual status and matching actor',async()=>{
 const entry={matchId:'a'.repeat(64),groupId:'club',actorId:'fixture-2',createdAt:now-10,expiresAt:now+10000,extra:'not returned'};
 let status={state:'mutual',peer:'fixture-2'};
 const args={uid:'fixture-1',entry,serviceFor:()=>({respond:async(uid,id,action)=>{assert.equal(uid,'fixture-1');assert.equal(id,entry.matchId);assert.equal(action,'status');return status;}}),clock:()=>now};
 assert.deepEqual(await validateNowNotice(args),{matchId:entry.matchId,groupId:'club',actorId:'fixture-2',createdAt:now-10,expiresAt:now+10000});
 for(const x of [{state:'waiting'},{state:'unavailable'},{state:'mutual',peer:'fixture-3'}]){status=x;assert.equal(await validateNowNotice(args),null);}
 assert.equal(await validateNowNotice({...args,entry:{...entry,expiresAt:now}}),null);
 assert.equal(await validateNowNotice({...args,serviceFor:()=>null}),null);
});
