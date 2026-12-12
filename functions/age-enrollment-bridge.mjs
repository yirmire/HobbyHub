import {validLiveEnrollmentPlan} from './age-enrollment-live.mjs';
const project='hubbyhub-98c71';
const environment='transition-enrollment-live';
const uidOK=uid=>typeof uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(uid);
const timeOK=n=>Number.isSafeInteger(n)&&n>=0;

// A pending enrollment only permits accessing Kai verification. It is never
// a proof or social authorization; the existing Live proof evaluator and
// synchronization remain independently responsible for that.
export function validPendingEnrollment(plan,entry,uid,now=Date.now()){
  if(!uidOK(uid)||!timeOK(now)||!validLiveEnrollmentPlan(plan)||plan.mode!=='scheduled'||now<plan.noticeAt||
    !entry||Object.keys(entry).sort().join(',')!=='accountCreatedAt,cohort,enrolledAt,environment,planId,requiredAt,source,state,uid'||
    entry.environment!==environment||entry.uid!==uid||entry.planId!==plan.planId||entry.state!=='awaiting-age'||
    ![entry.accountCreatedAt,entry.enrolledAt,entry.requiredAt].every(timeOK)||entry.accountCreatedAt>entry.enrolledAt||
    entry.enrolledAt<plan.noticeAt||entry.enrolledAt>now)return false;
  const cohort=entry.accountCreatedAt>=plan.newAccountAt?'new':'existing';
  const requiredAt=cohort==='new'?plan.newAccountAt:plan.existingDeadline;
  return entry.cohort===cohort&&entry.requiredAt===requiredAt&&
    (entry.source==='automatic'?entry.enrolledAt>=requiredAt:
      entry.source==='voluntary'&&cohort==='existing'&&entry.enrolledAt<requiredAt);
}

// Read only from the isolated enrollment database and use a consistent
// transaction. No reads at all while the integration switch is off.
export function createEnrollmentVerificationGate(db,{enabled=()=>false,now=()=>Date.now()}={}){
  if(db?.databaseId!=='hobbyhub-age-enrollment'||typeof enabled!=='function')throw Error('Invalid enrollment bridge database');
  const root=db.collection('artifacts').doc(project);
  return async uid=>{
    if(!uidOK(uid)||enabled()!==true)return false;
    return db.runTransaction(async tx=>{
      if(enabled()!==true)return false;
      const plan=(await tx.get(root.collection('ageEnrollmentConfig').doc('rollout'))).data();
      if(!validLiveEnrollmentPlan(plan)||plan.mode!=='scheduled')return false;
      const entry=(await tx.get(root.collection('ageEnrollments').doc(uid))).data();
      return enabled()===true&&validPendingEnrollment(plan,entry,uid,now());
    },{readOnly:true});
  };
}

// Preserve the current static pilots and time-limited invitations. A valid
// enrollment supplements them only when the new integration is enabled.
export function combineVerificationEligibility(pilot,automatic){
  return async uid=>uidOK(uid)&&(await pilot(uid)||await automatic(uid));
}

// Before a new automatic participant can initiate a provider request, verify
// that the account is still active with the member's own authenticated token.
// The synchronizer checks the closure marker in its social transaction too.
export function createEnrollmentRequestGate(pilot,automatic,active){
  return async(uid,token)=>{
    if(!uidOK(uid))return false;
    if(await pilot(uid))return true;
    if(!await automatic(uid))return false;
    return await active(uid,token)===true;
  };
}
