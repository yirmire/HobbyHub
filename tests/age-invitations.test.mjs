import test from 'node:test';
import assert from 'node:assert/strict';
import {createLiveInvitationGate,createVoluntaryAgeGate,validAdultInvitation} from '../functions/age-invitations.mjs';
import {kaiAgeLiveHandler} from '../functions/kai-age-live.mjs';
const now=Date.UTC(2026,11,12), week=7*86400000;
const invite={scope:'adult-live-pilot',state:'invited',createdAt:now,expiresAt:now+week};
test('adult invitations expire, cannot assert verification, and require isolated Live storage',async()=>{
  let reads=0;
  const rows={adult:invite,expired:{...invite,expiresAt:now},wrong:{...invite,scope:'family'},forged:{...invite,verified:true}};
  const db={databaseId:'hobbyhub-age-live',collection:()=>({doc:()=>({collection:()=>({doc:uid=>({get:async()=>{reads++;return {data:()=>rows[uid]};}})})})})};
  assert.throws(()=>createLiveInvitationGate({...db,databaseId:'hobbyhub-age-test'},{enrolled:()=>true}));
  const gate=createLiveInvitationGate(db,{enrolled:uid=>uid==='original',now:()=>now});
  assert.equal(await gate('original'),true);assert.equal(reads,0);
  assert.equal(await gate('adult'),true);
  for(const uid of ['expired','wrong','forged','visitor','bad/path'])assert.equal(await gate(uid),false);
  assert.equal(validAdultInvitation({...invite,expiresAt:now+week+1},now),false);
});
test('asynchronous invitation denial cannot bypass the Live handler',async()=>{
  let calls=0;
  const handler=kaiAgeLiveHandler({verify:async()=>({uid:'visitor',email_verified:true}),permitted:async()=>false,serviceFor:()=>{calls++;return {};}});
  const res={set(){return this;},status(code){this.code=code;return this;},json(body){this.body=body;return this;}};
  await handler({method:'POST',body:{action:'status'},get:()=> 'Bearer fixture'},res);
  assert.equal(res.code,403);assert.equal(calls,0);
});

test('voluntary rollout requires an explicit server-owned configuration',async()=>{
  let value,reads=0;
  const db={databaseId:'hobbyhub-age-live',collection:()=>({doc:()=>({collection:()=>({doc:()=>({get:async()=>{
    reads++;
    return {data:()=>value};
  }})})})})};
  assert.throws(()=>createVoluntaryAgeGate({...db,databaseId:'(default)'}));
  const gate=createVoluntaryAgeGate(db);
  assert.equal(await gate('bad/path'),false);
  assert.equal(reads,0);
  for(const config of [undefined,{enabled:true},{enabled:true,mode:'adult-live-voluntary',required:true},{enabled:false,mode:'adult-live-voluntary'}]){
    value=config;
    assert.equal(await gate('member'),false);
  }
  value={enabled:true,mode:'adult-live-voluntary'};
  assert.equal(await gate('member'),true);
});
