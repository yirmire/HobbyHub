import test from 'node:test';
import assert from 'node:assert/strict';
import {previewAgeTransition} from '../scripts/age-transition-plan.mjs';
const day=86400000;
const noticeAt=Date.UTC(2027,0,1),newAccountAt=noticeAt+7*day,existingDeadline=noticeAt+30*day;
const plan={environment:'transition-preview',mode:'scheduled',noticeAt,newAccountAt,existingDeadline};
const existing={createdAt:noticeAt-day,emailVerified:true,enabled:true,closed:false};
const decision=(now,account=existing,grant=null,p=plan)=>previewAgeTransition({plan:p,account,grant,now});
const proof=now=>({issuer:'kai-live',ageBand:'18+',checkedAt:now,validUntil:now+day});

test('transition simulation has separate notice, existing-account grace and future registration cutoff',()=>{
  assert.equal(decision(noticeAt-1).stage,'unchanged');
  assert.equal(decision(noticeAt).stage,'notice');
  assert.equal(decision(newAccountAt).stage,'existing-grace');
  const newAccount={...existing,createdAt:newAccountAt};
  assert.equal(decision(newAccountAt,newAccount).stage,'confirm-age');
  assert.equal(decision(existingDeadline-1).stage,'existing-grace');
  assert.equal(decision(existingDeadline).stage,'confirm-age');
  assert.deepEqual(decision(existingDeadline,existing,proof(existingDeadline)),{previewOnly:true,stage:'proof-ready'});
});
test('transition simulation never accepts unverified email, test proof, expired proof or a closed account',()=>{
  const now=existingDeadline;
  assert.equal(decision(now,{...existing,emailVerified:false},proof(now)).stage,'confirm-email');
  assert.equal(decision(now,existing,{...proof(now),issuer:'kai-test'}).stage,'confirm-age');
  assert.equal(decision(now,existing,proof(now-day)).stage,'confirm-age');
  assert.equal(decision(now,{...existing,closed:true},proof(now)).stage,'support-only');
  assert.equal(decision(now,{...existing,enabled:false},proof(now)).stage,'support-only');
  assert.equal(decision(now,{...existing,createdAt:now+1},proof(now)).stage,'review-account');
});
test('transition simulation is explicitly disabled or rejects invalid schedules and live input',()=>{
  assert.equal(decision(existingDeadline,existing,null,{environment:'transition-preview',mode:'off'}).stage,'unchanged');
  assert.equal(decision(existingDeadline,existing,null,{...plan,environment:'live'}).stage,'invalid-plan');
  assert.equal(decision(existingDeadline,existing,null,{...plan,newAccountAt:noticeAt}).stage,'invalid-plan');
  assert.equal(decision(existingDeadline,existing,null,{...plan,existingDeadline:newAccountAt}).stage,'invalid-plan');
});
