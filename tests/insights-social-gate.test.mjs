import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoSocialGate,createDemoGatedReportReader} from '../experiments/insights/demo-social-gate.mjs';
const credentials={idToken:'fixture-token',appCheckToken:'fixture-app'};
const options={projectId:'demo-hobbyhub-insights',emulatorHost:'127.0.0.1:8080',verifyIdentity:async()=>({uid:'fixture-1',active:true,emailVerified:true}),verifyAppCheck:async()=>true};
test('official rule probe uses own uid, local origin and Firestore-specific 404',async()=>{
 let url,headers;
 const gate=createDemoSocialGate({...options,fetchImpl:async(u,o)=>{url=u;headers=o.headers;return {status:404,json:async()=>({error:{status:'NOT_FOUND'}})};}});
 assert.deepEqual(await gate(credentials),{uid:'fixture-1'});
 assert.match(url,/^http:\/\/127\.0\.0\.1:8080\/v1\/projects\/demo-hobbyhub-insights\/.*\/ageAccessCheck\/fixture-1$/);
 assert.equal(headers.authorization,'Bearer fixture-token');
});
test('deny on wrong project, unverified identity, invalid app check or ambiguous probe',async()=>{
 assert.throws(()=>createDemoSocialGate({...options,projectId:'real'}));
 assert.throws(()=>createDemoSocialGate({...options,emulatorHost:'example.test:8080'}));
 for(const response of [{status:403},{status:503},{status:404,json:async()=>({})},{status:404,json:async()=>{throw Error('bad');}}]){
  assert.equal(await createDemoSocialGate({...options,fetchImpl:async()=>response})(credentials),null);
 }
 let probes=0;
 for(const patch of [{verifyAppCheck:async()=>false},{verifyIdentity:async()=>({uid:'fixture-1',active:false,emailVerified:true})},{verifyIdentity:async()=>({uid:'fixture-1',active:true,emailVerified:false})},{verifyIdentity:async()=>({uid:'real',active:true,emailVerified:true})}]){
  assert.equal(await createDemoSocialGate({...options,...patch,fetchImpl:async()=>{probes++;return {status:200};}})(credentials),null);
 }assert.equal(probes,0);
});
test('reader rejects forged uid, missing role, revoked policy and swapped identity',async()=>{
 const body={periodEnd:'2026-12-13'};
 const report={source:'synthetic',status:'suppressed'};
 const disclosure={read:async uid=>uid==='fixture-1'?report:null};
 let identities=[{uid:'fixture-1'},{uid:'fixture-1'}];
 const reader=createDemoGatedReportReader({gate:async()=>identities.shift(),disclosure});
 assert.equal((await reader(credentials,{...body,uid:'fixture-1'})).status,400);
 assert.deepEqual(await reader(credentials,body),{status:200,report});
 identities=[{uid:'fixture-1'},null];assert.equal((await reader(credentials,body)).status,403);
 identities=[{uid:'fixture-1'},{uid:'fixture-2'}];assert.equal((await reader(credentials,body)).status,403);
 identities=[{uid:'fixture-2'}];assert.equal((await reader(credentials,body)).status,404);
});
