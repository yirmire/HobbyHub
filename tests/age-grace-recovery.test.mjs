import test from 'node:test';
import assert from 'node:assert/strict';
import {graceRecoveryCandidate,recoverGrace,sameScheduledPlan} from '../scripts/age-grace-recovery.mjs';
import {proposedPlan as plan} from '../scripts/age-transition-inventory.mjs';
const now=plan.newAccountAt+1;
const account={localId:'member',createdAt:String(plan.newAccountAt-1),emailVerified:false};
const marker=graceRecoveryCandidate(plan,account,false,null,now).marker;
test('recovery uses exact creation time, excludes closed, disabled, new and expired accounts',()=>{
 assert.equal(marker.accountCreatedAt,plan.newAccountAt-1);
 assert.equal(marker.validUntil,plan.existingDeadline);
 for(const [record,closed,time] of [[account,true,now],[{...account,disabled:true},false,now],[{...account,createdAt:String(plan.newAccountAt)},false,now],[account,false,plan.existingDeadline],[null,false,now]]){
   assert.equal(graceRecoveryCandidate(plan,record,closed,null,time).state,'ineligible');
 }
 assert.equal(graceRecoveryCandidate(plan,account,false,marker,now).state,'covered');
 assert.equal(graceRecoveryCandidate(plan,account,false,{...marker,validUntil:marker.validUntil+1},now).state,'review');
});
test('recovery is idempotent and refuses mismatched plans or conflicting records',async()=>{
 let saved=null,writes=0,closed=false,social=plan,enrollment=plan,record=account;
 const recover=(at=now)=>recoverGrace({plan,uid:'member',now:()=>at,lookupAccount:async()=>record,readEnrollmentPlan:async()=>enrollment,
   transaction:async work=>work({plan:async()=>social,closed:async()=>closed,marker:async()=>saved,create:(uid,value)=>{assert.equal(uid,'member');writes++;saved=value;}})});
 assert.equal(await recover(),'created');
 assert.equal(await recover(),'covered');
 assert.equal(writes,1);
 saved={...marker,accountCreatedAt:0};
 assert.equal(await recover(),'review');assert.equal(writes,1);
 saved=null;closed=true;assert.equal(await recover(),'ineligible');
 closed=false;record={...account,localId:'other'};assert.equal(await recover(),'ineligible');
 record=account;social={...plan,planId:'different'};await assert.rejects(recover());
 social=plan;enrollment={environment:plan.environment,mode:'off'};await assert.rejects(recover());
 enrollment=plan;await assert.rejects(recover(plan.noticeAt-1));await assert.rejects(recover(plan.existingDeadline));
 assert.equal(writes,1);
 assert.equal(sameScheduledPlan(plan,{...plan,extra:true}),false);
});
