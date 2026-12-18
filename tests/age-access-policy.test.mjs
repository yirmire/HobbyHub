import test from 'node:test';
import assert from 'node:assert/strict';
import {ageAccessRequiredByConfig,validMirroredGrant,createSocialAccessVerifier,loadPushAgeAccess} from '../functions/age-access-policy.mjs';
const grant=()=>{const checkedAt=Date.now()-1000;return {issuer:'kai-live',ageBand:'18+',checkedAt,validUntil:checkedAt+86400000};};
test('admin age policy matches off, pilot and general rules',()=>{
  assert.equal(ageAccessRequiredByConfig(null,'a'),false);
  assert.equal(ageAccessRequiredByConfig({mode:'off'},'a'),false);
  assert.equal(ageAccessRequiredByConfig({mode:'pilot',pilotUids:['a']},'a'),true);
  assert.equal(ageAccessRequiredByConfig({mode:'pilot',pilotUids:['a']},'b'),false);
  assert.equal(ageAccessRequiredByConfig({mode:'pilot',pilotUids:'a'},'b'),true);
  assert.equal(ageAccessRequiredByConfig({mode:'pilot',pilotUids:null},'b'),true);
  assert.equal(ageAccessRequiredByConfig({mode:'all'},'b'),true);
  assert.equal(ageAccessRequiredByConfig({mode:'bad'},'b'),true);
  assert.equal(validMirroredGrant(grant()),true);
  assert.equal(validMirroredGrant({...grant(),issuer:'kai-test'}),false);
  assert.equal(validMirroredGrant({...grant(),extra:true}),false);
});
test('HTTP access probe is off by default and fails closed on denial or network errors',async()=>{
  let enabled=false,status=200,calls=0;
  const user={uid:'a'};
  const verify=createSocialAccessVerifier({verify:async token=>token==='verified'?user:null,enabled:()=>enabled,
    probe:async(uid,token)=>{calls++;assert.equal(uid,'a');assert.equal(token,'verified');if(status===0)throw Error('offline');return {status};}});
  assert.equal(await verify('bad'),null);
  assert.equal(await verify('verified'),user);
  assert.equal(calls,0);
  enabled=true;
  for(const code of [200,404]){status=code;assert.equal(await verify('verified'),user);}
  for(const code of [401,403,500,0]){status=code;assert.equal(await verify('verified'),null);}
});
test('push policy skips private reads when disabled and denies invalid or closed grants when active',async()=>{
  let reads=0;
  const docs={'ageAccessConfig/rollout':{mode:'all'},'ageAccessGrants/adult':grant(),'ageAccessGrants/closed':grant(),'closedAccounts/closed':{}};
  const snapshot=path=>({exists:Object.hasOwn(docs,path),data:()=>docs[path]});
  const db={doc:full=>{const path=full.replace('artifacts/project/','');return {path,get:async()=>{reads++;return snapshot(path);}};},
    getAll:async(...refs)=>{reads+=refs.length;return refs.map(ref=>snapshot(ref.path));}};
  const off=await loadPushAgeAccess(db,'project',false);
  assert.equal(await off('any'),true);assert.equal(reads,0);
  const on=await loadPushAgeAccess(db,'project',true);
  assert.equal(await on('adult'),true);
  assert.equal(await on('unknown'),false);
  assert.equal(await on('closed'),false);
  assert.equal(await on('bad/path'),false);
  const before=reads;
  const pilot=await loadPushAgeAccess(db,'project',true,new Set(['adult']));
  assert.equal(await pilot('regular'),true);
  assert.equal(reads,before);
  assert.equal(await pilot('adult'),true);
});
test('the controlled HTTP rollout bypasses probes for nonparticipants',async()=>{
  let calls=0;
  const verify=createSocialAccessVerifier({
    verify:async token=>({uid:token}),
    enabled:user=>user.uid==='pilot',
    probe:async()=>{calls++;return {status:403};}
  });
  assert.deepEqual(await verify('other'),{uid:'other'});
  assert.equal(calls,0);
  assert.equal(await verify('pilot'),null);
  assert.equal(calls,1);
});

test('transition push checks cover non-pilots and reject unknown, closed and expired-grace accounts',async()=>{
  const at=Date.UTC(2027,0,9),day=86400000;
  const plan={environment:'transition-enrollment-live',mode:'scheduled',planId:'fixture',noticeAt:at-2*day,newAccountAt:at-day,existingDeadline:at+day};
  const grace=uid=>({issuer:'firebase-auth',uid,planId:'fixture',accountCreatedAt:at-3*day,validUntil:at+day});
  const proof={issuer:'kai-live',ageBand:'18+',checkedAt:at,validUntil:at+day};
  const docs={'ageAccessConfig/rollout':{mode:'pilot',pilotUids:['pilot']},'ageTransitionConfig/rollout':plan,
    'ageTransitionGrace/legacy':grace('legacy'),'ageTransitionGrace/pilot':grace('pilot'),'ageTransitionGrace/closed':grace('closed'),
    'closedAccounts/closed':{},'ageAccessGrants/adult':proof,'ageAccessGrants/closed':proof};
  const reads=[];
  const snapshot=path=>({exists:Object.hasOwn(docs,path),data:()=>docs[path]});
  const db={doc:full=>{const path=full.replace('artifacts/project/','');return {path,get:async()=>{reads.push(path);return snapshot(path);}};},
    getAll:async(...refs)=>refs.map(ref=>snapshot(ref.path))};
  const disabled=await loadPushAgeAccess(db,'project',true,new Set(['pilot']));
  assert.equal(await disabled('legacy'),true);assert.deepEqual(reads,[]);
  const active=await loadPushAgeAccess(db,'project',true,new Set(['pilot']),{transitionEnabled:true,now:()=>at});
  assert.equal(await active('legacy'),true);
  assert.equal(await active('new'),false);
  assert.equal(await active('adult'),true);
  assert.equal(await active('closed'),false);
  assert.equal(await active('pilot'),false); // grace cannot defeat existing pilot
  const late=await loadPushAgeAccess(db,'project',true,new Set(['pilot']),{transitionEnabled:true,now:()=>at+day});
  assert.equal(await late('legacy'),false);
  delete docs['ageTransitionConfig/rollout'];
  const invalid=await loadPushAgeAccess(db,'project',false,null,{transitionEnabled:true,now:()=>at});
  assert.equal(await invalid('legacy'),false);
});
