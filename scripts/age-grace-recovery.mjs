import {prepareGraceMarker} from './age-transition-grace.mjs';
import {validLiveEnrollmentPlan} from '../functions/age-enrollment-live.mjs';
import {validTransitionGrace} from '../functions/age-access-policy.mjs';

export function sameScheduledPlan(expected,actual){
 return validLiveEnrollmentPlan(expected)&&expected.mode==='scheduled'&&validLiveEnrollmentPlan(actual)&&
   Object.keys(expected).every(key=>expected[key]===actual[key]);
}

// Only called on server-sourced, freshly read metadata. A missing marker is
// recoverable for a pre-cutoff account; an inconsistent marker needs review.
export function graceRecoveryCandidate(plan,account,closed,marker,now=Date.now()){
 if(closed||!account||(account.disabled!==undefined&&typeof account.disabled!=='boolean'))return {state:'ineligible'};
 const uid=account.localId;
 const candidate=prepareGraceMarker(plan,uid,account,now);
 if(!candidate)return {state:'ineligible'};
 if(marker!==null){
  const valid=validTransitionGrace(plan,uid,marker,now)&&marker.accountCreatedAt===candidate.accountCreatedAt;
  return {state:valid?'covered':'review'};
 }
 return {state:'missing',marker:candidate};
}

// Never update a conflicting record or alter a rollout configuration.
export async function recoverGrace({plan,readEnrollmentPlan,lookupAccount,transaction,uid,now=Date.now}){
 if(!sameScheduledPlan(plan,await readEnrollmentPlan()))throw Error('Enrollment plan differs');
 if(now()<plan.noticeAt||now()>=plan.existingDeadline)throw Error('Outside recovery window');
 const account=await lookupAccount(uid);
 if(account?.localId!==uid)return 'ineligible';
 return transaction(async tx=>{
  const socialPlan=await tx.plan();
  if(!sameScheduledPlan(plan,socialPlan))throw Error('Social plan differs');
  const closed=await tx.closed(uid);
  const marker=await tx.marker(uid);
  if(!sameScheduledPlan(plan,await readEnrollmentPlan()))throw Error('Enrollment plan differs');
  const at=now();
  if(at<plan.noticeAt||at>=plan.existingDeadline)throw Error('Outside recovery window');
  const result=graceRecoveryCandidate(plan,account,closed,marker,at);
  if(result.state==='missing'){
   tx.create(uid,result.marker);
   return 'created';
  }
  return result.state;
 });
}
