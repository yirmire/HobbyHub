import test from 'node:test';
import assert from 'node:assert/strict';
import {assessAgePilot,socialFunctions,liveFunctions} from '../scripts/age-rollout-preflight.mjs';
const now=Date.UTC(2026,11,12,12);
function fixture(){
  const grant={issuer:'kai-live',ageBand:'18+',checkedAt:now-1000,validUntil:now-1000+86400000};
  const participants=['existing','candidate'].map(uid=>({uid,emailVerified:true,enabled:true,closed:false,
    live:{uid,environment:'live',state:'verified_adult_live',referenceKind:'session',grant:{...grant}},
    mirror:{...grant},invitation:{scope:'adult-live-pilot',state:'invited',createdAt:now-1000,expiresAt:now+86400000}}));
  const functions=Object.fromEntries([...socialFunctions,...liveFunctions].map(name=>[name,{active:true,ageChecks:true,members:['existing','candidate']}]));
  return {now,config:{mode:'pilot',pilotUids:['existing']},participants,functions};
}
test('preflight requires valid Live proof, matching mirror and aligned deployment without changing rollout',()=>{
  const f=fixture();const before=JSON.stringify(f);
  const result=assessAgePilot(f);
  assert.equal(result.readyForOperatorReview,true);
  assert.deepEqual(result.participants.map(p=>[p.enrolled,p.eligible]),[[true,true],[false,true]]);
  assert.equal(JSON.stringify(f),before);
  assert.doesNotMatch(JSON.stringify(result),/existing|candidate|checkedAt|validUntil/);
});
test('preflight stops for missing, mismatched, expired, wrong-environment or unauthorized proof',()=>{
  for(const mutate of [
    p=>p.live=null,p=>p.live.uid='someone',p=>p.live.environment='test',
    p=>p.mirror.checkedAt--,p=>p.mirror.validUntil=now,p=>p.mirror.extra=true,
    p=>p.invitation.expiresAt=now,p=>p.emailVerified=false,p=>p.enabled=false,p=>p.closed=true
  ]){
    const f=fixture();mutate(f.participants[1]);
    assert.equal(assessAgePilot(f).readyForOperatorReview,false);
  }
});
test('preflight rejects mixed function releases, non-pilot mode and omitted participants',()=>{
  for(const mutate of [
    f=>f.functions.privateAudio.members=['existing'],
    f=>f.functions.pushPublication.ageChecks=false,
    f=>f.functions.syncAgeAccessGrant.active=false,
    f=>f.functions.hobbyHubAgeLive.members=['existing'],
    f=>f.config.mode='all',f=>f.config.mode='off',
    f=>f.config.pilotUids.push('other'),f=>f.config.pilotUids.push('existing')
  ]){
    const f=fixture();mutate(f);assert.equal(assessAgePilot(f).readyForOperatorReview,false);
  }
  const f=fixture();f.participants.push(f.participants[0]);
  assert.throws(()=>assessAgePilot(f));
});
