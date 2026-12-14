import test from 'node:test';
import assert from 'node:assert/strict';
import {validPendingEnrollment,createEnrollmentVerificationGate,combineVerificationEligibility,createEnrollmentRequestGate} from '../functions/age-enrollment-bridge.mjs';
import {createAgeGrantSynchronizer} from '../functions/age-access-sync.mjs';
import {prepareGraceMarker} from '../scripts/age-transition-grace.mjs';
import {transitionAgeRequired,validTransitionGrace} from '../functions/age-access-policy.mjs';

const root='artifacts/hubbyhub-98c71/';
const day=86400000,noticeAt=Date.UTC(2027,0,1),newAccountAt=noticeAt+7*day,existingDeadline=noticeAt+30*day;
const plan={environment:'transition-enrollment-live',mode:'scheduled',planId:'fixture',noticeAt,newAccountAt,existingDeadline};
const entry={environment:'transition-enrollment-live',uid:'candidate',planId:'fixture',state:'awaiting-age',
  accountCreatedAt:newAccountAt,cohort:'new',requiredAt:newAccountAt,enrolledAt:newAccountAt,source:'automatic'};
function database(databaseId){
  const rows=new Map();let reads=0,time=1;
  const pathRef=path=>({path,collection:name=>({doc:id=>pathRef(path+'/'+name+'/'+id)}),
    get:async()=>{reads++;return {data:()=>rows.get(path),exists:rows.has(path),readTime:{seconds:time,nanoseconds:0}};}});
  return {databaseId,rows,reads:()=>reads,tick:()=>{time++;},collection:name=>({doc:id=>pathRef(name+'/'+id)}),
    runTransaction:async fn=>fn({get:ref=>ref.get(),set:(ref,data)=>rows.set(ref.path,data)})};
}
test('automatic enrollment remains off by default, rejects malformed records and preserves existing pilots',async()=>{
  const enrollment=database('hobbyhub-age-enrollment');
  enrollment.rows.set(root+'ageEnrollmentConfig/rollout',plan);
  enrollment.rows.set(root+'ageEnrollments/candidate',entry);
  let enabled=false;
  const gate=createEnrollmentVerificationGate(enrollment,{enabled:()=>enabled,now:()=>newAccountAt});
  const combined=combineVerificationEligibility(uid=>uid==='pilot',gate);
  assert.equal(await combined('pilot'),true);assert.equal(enrollment.reads(),0);
  assert.equal(await combined('candidate'),false);assert.equal(enrollment.reads(),0);
  enabled=true;
  assert.equal(await combined('candidate'),true);
  for(const bad of [{...entry,uid:'other'},{...entry,environment:'transition-enrollment-test'},
    {...entry,planId:'other'},{...entry,source:'voluntary'},{...entry,requiredAt:existingDeadline},
    {...entry,enrolledAt:newAccountAt+1},{...entry,grant:true},{...entry,state:'verified_adult_live'}]){
    enrollment.rows.set(root+'ageEnrollments/candidate',bad);assert.equal(await gate('candidate'),false);
  }
  enrollment.rows.set(root+'ageEnrollments/candidate',entry);
  enrollment.rows.set(root+'ageEnrollmentConfig/rollout',{environment:plan.environment,mode:'off'});
  assert.equal(await gate('candidate'),false);
  assert.throws(()=>createEnrollmentVerificationGate(database('hobbyhub-age-live')));
  assert.equal(validPendingEnrollment(plan,entry,'candidate',newAccountAt-1),false);
});
test('new eligibility requires an active account before provider access; pending enrollment alone never grants social access',async()=>{
  const enrollment=database('hobbyhub-age-enrollment');
  enrollment.rows.set(root+'ageEnrollmentConfig/rollout',plan);enrollment.rows.set(root+'ageEnrollments/candidate',entry);
  const automatic=createEnrollmentVerificationGate(enrollment,{enabled:()=>true,now:()=>newAccountAt});
  let active=false,calls=0;
  const requestGate=createEnrollmentRequestGate(uid=>uid==='pilot',automatic,async(uid,token)=>{
    calls++;assert.ok(['pilot','candidate'].includes(uid));assert.equal(token,'verified-token');return active;
  });
  assert.equal(await requestGate('pilot','verified-token'),false);assert.equal(calls,1);
  assert.equal(await requestGate('candidate','verified-token'),false);
  active=true;assert.equal(await requestGate('candidate','verified-token'),true);
  assert.equal(await requestGate('pilot','verified-token'),true);
  assert.equal(await requestGate('other','verified-token'),false);
  const live=database('hobbyhub-age-live'),social=database('(default)');
  const sync=createAgeGrantSynchronizer(live,social,{permitted:combineVerificationEligibility(()=>false,automatic),now:()=>newAccountAt});
  assert.equal(await sync('candidate'),'revoked');
  assert.deepEqual(social.rows.get(root+'ageAccessGrants/candidate'),{state:'revoked'});
  const proof={issuer:'kai-live',ageBand:'18+',checkedAt:newAccountAt,validUntil:newAccountAt+day};
  live.rows.set(root+'ageAssuranceLive/candidate',{environment:'live',uid:'candidate',referenceKind:'session',referenceId:'private-fixture',state:'verified_adult_live',grant:proof});
  live.tick();assert.equal(await sync('candidate'),'mirrored');
  assert.deepEqual(social.rows.get(root+'ageAccessGrants/candidate'),proof);
  assert.doesNotMatch(JSON.stringify([...social.rows.values()]),/private-fixture/);
  social.rows.set(root+'closedAccounts/candidate',{});live.tick();
  assert.equal(await sync('candidate'),'revoked');
});
test('grace markers are bound to the exact trusted millisecond cutoff and valid only during the approved plan',()=>{
  const before={localId:'legacy',createdAt:String(newAccountAt-1),disabled:false};
  const grant=prepareGraceMarker(plan,'legacy',before,newAccountAt);
  assert.equal(validTransitionGrace(plan,'legacy',grant,newAccountAt),true);
  assert.equal(transitionAgeRequired(plan,'legacy',grant,newAccountAt),false);
  assert.equal(transitionAgeRequired(plan,'legacy',grant,existingDeadline),true);
  assert.equal(transitionAgeRequired(plan,'legacy',null,newAccountAt),true);
  for(const invalid of [{...before,createdAt:String(newAccountAt)},{...before,createdAt:String(newAccountAt+1)},{...before,disabled:true},{...before,localId:'other'}])
    assert.equal(prepareGraceMarker(plan,'legacy',invalid,newAccountAt),null);
  assert.equal(transitionAgeRequired(plan,'legacy',{...grant,uid:'other'},newAccountAt),true);
  assert.equal(transitionAgeRequired(plan,'legacy',{...grant,planId:'old'},newAccountAt),true);
  assert.equal(transitionAgeRequired(plan,'legacy',{...grant,validUntil:existingDeadline+day},newAccountAt),true);
  assert.equal(transitionAgeRequired(null,'legacy',grant,newAccountAt),true);
  assert.equal(transitionAgeRequired({environment:plan.environment,mode:'off'},'legacy',grant,newAccountAt),false);
  assert.equal(transitionAgeRequired(plan,'new',null,newAccountAt-1),false);
});
