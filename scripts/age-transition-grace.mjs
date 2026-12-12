import {validLiveEnrollmentPlan} from '../functions/age-enrollment-live.mjs';

// Planning helper only. Takes a trusted administrative Identity Platform
// record with exact millisecond createdAt (not rounded SDK display metadata);
// no production reads/writes. Existing accounts need a pre-cutoff marker
// before enabling transition rules. Never trust a browser creation date.
export function prepareGraceMarker(plan,uid,adminRecord,now=Date.now()){
  if(!validLiveEnrollmentPlan(plan)||plan.mode!=='scheduled'||!Number.isSafeInteger(now)||
    now>=plan.existingDeadline)return null;
  if(typeof uid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(uid)||adminRecord?.localId!==uid||adminRecord.disabled===true||
    typeof adminRecord.createdAt!=='string'||!/^[0-9]{1,16}$/.test(adminRecord.createdAt))return null;
  const createdAt=Number(adminRecord.createdAt);
  if(!Number.isSafeInteger(createdAt)||createdAt<0||createdAt>now||createdAt>=plan.newAccountAt)return null;
  return {issuer:'firebase-auth',uid,planId:plan.planId,accountCreatedAt:createdAt,validUntil:plan.existingDeadline};
}
