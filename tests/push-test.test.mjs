import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createPushTestHandler,createPushTestStore} from '../functions/push-test.mjs';
const deviceId='a'.repeat(64),token='fixture-device-token'.repeat(3);
function fixture(){
 let enabled=true,allowed=true,claim={status:'ready',token},valid=true,calls=0,sent=[];
 const handler=createPushTestHandler({enabled:()=>enabled,allowed:uid=>allowed&&uid==='fixture',verify:async t=>t==='valid'?{uid:'fixture'}:null,store:{claim:async()=>{calls++;return claim;},stillAllowed:async()=>valid},send:async payload=>sent.push(payload),clock:()=>100000});
 const request=async(body={deviceId},bearer='valid',method='POST')=>{
  const res={set(){return this},status(code){this.code=code;return this},json(value){this.body=value}};
  await handler({method,body,get:()=>bearer?'Bearer '+bearer:null},res);return res;
 };
 return {request,sent,calls:()=>calls,enable:v=>enabled=v,allow:v=>allowed=v,claim:v=>claim=v,valid:v=>valid=v};
}
test('diagnostic is disabled by default configuration and rejects untrusted targets and fields',async()=>{
 const f=fixture();f.enable(false);assert.equal((await f.request()).code,404);f.enable(true);
 assert.equal((await f.request({deviceId,uid:'other'})).code,400);
 assert.equal((await f.request({deviceId:'invalid'})).code,400);
 assert.equal((await f.request({deviceId},'')).code,401);
 assert.equal((await f.request({deviceId},'invalid')).code,403);
 f.allow(false);assert.equal((await f.request()).code,403);assert.equal(f.calls(),0);
});
test('one fixed notification to verified target; FCM acceptance is not delivery',async()=>{
 const f=fixture();const res=await f.request();assert.deepEqual(res.body,{status:'accepted'});assert.equal(f.sent.length,1);assert.equal(f.sent[0].token,token);assert.equal(f.sent[0].webpush.headers.TTL,'120');assert.equal(Object.hasOwn(f.sent[0],'data'),false);
 f.claim({status:'limited'});assert.equal((await f.request()).code,429);
 f.claim({status:'ready',token});f.valid(false);assert.equal((await f.request()).code,403);assert.equal(f.sent.length,1);
});
test('store requires own active fresh device with matching hash and rate limits per member',async()=>{
 const now=Date.parse('2026-12-18T12:00:00Z'),id=createHash('sha256').update(token).digest('hex');
 let device={uid:'fixture',token,updatedAt:{toMillis:()=>now-1}},closed=false,attempt;
 const snapshots=()=>[{data:()=>device},{exists:closed},{exists:!!attempt,data:()=>attempt}];
 const root={doc:path=>path};
 const db={doc:path=>root.doc(path.replace('artifacts/demo-push/','')),runTransaction:fn=>fn({getAll:async()=>snapshots(),set:(ref,data)=>{attempt=data;}}),getAll:async()=>snapshots().slice(0,2)};
 const store=createPushTestStore(db,'demo-push');
 assert.equal((await store.claim('other',id,now)).status,'unavailable');
 assert.equal((await store.claim('fixture',deviceId,now)).status,'unavailable');
 assert.equal((await store.claim('fixture',id,now)).status,'ready');
 assert.equal((await store.claim('fixture',id,now+1)).status,'limited');
 assert.equal(await store.stillAllowed('fixture',id,token,now),true);
 closed=true;assert.equal(await store.stillAllowed('fixture',id,token,now),false);
 closed=false;device=null;assert.equal(await store.stillAllowed('fixture',id,token,now),false);
});
