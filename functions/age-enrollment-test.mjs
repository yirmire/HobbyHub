// Rehearsal only. Not exported as a deployed Firebase function. No live
// invitation, age grant or account-access change can originate here.
const environment='transition-enrollment-test';
const uidOK=uid=>typeof uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(uid);
const planIdOK=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(id);
const timeOK=value=>Number.isSafeInteger(value)&&value>=0;
const keys=(value,expected)=>Boolean(value&&Object.keys(value).sort().join(',')===expected);
const result=(state,extra={})=>({previewOnly:true,state,...extra});

export function validEnrollmentTestPlan(plan){
  if(plan?.environment!==environment)return false;
  if(plan.mode==='off')return keys(plan,'environment,mode');
  return plan.mode==='scheduled'&&keys(plan,'environment,existingDeadline,mode,newAccountAt,noticeAt,planId')&&
    planIdOK(plan.planId)&&[plan.noticeAt,plan.newAccountAt,plan.existingDeadline].every(timeOK)&&
    plan.noticeAt<plan.newAccountAt&&plan.newAccountAt<plan.existingDeadline;
}

// This adapter takes an Admin SDK UserRecord (not an ID token claim or request
// body). The future service must resolve it for the authenticated UID.
export function accountFromAdminRecord(record,expectedUid){
  if(!uidOK(expectedUid)||record?.uid!==expectedUid||
    typeof record.emailVerified!=='boolean'||typeof record.disabled!=='boolean'||
    typeof record.metadata?.creationTime!=='string')return null;
  const createdAt=Date.parse(record.metadata.creationTime);
  if(!timeOK(createdAt))return null;
  return {uid:expectedUid,createdAt,emailVerified:record.emailVerified,enabled:!record.disabled};
}

export function classifyEnrollmentTest(plan,account,now){
  if(!validEnrollmentTestPlan(plan)||!timeOK(now))return result('unavailable');
  if(plan.mode==='off')return result('off');
  if(!uidOK(account?.uid)||!timeOK(account.createdAt)||account.createdAt>now||
    typeof account.emailVerified!=='boolean'||typeof account.enabled!=='boolean')return result('unavailable');
  if(!account.enabled)return result('support-only');
  if(now<plan.noticeAt)return result('not-open');
  const cohort=account.createdAt>=plan.newAccountAt?'new':'existing';
  const requiredAt=cohort==='new'?plan.newAccountAt:plan.existingDeadline;
  const required=now>=requiredAt;
  return result(required?'required':now<plan.newAccountAt?'notice':'grace',{cohort,requiredAt,required});
}

function validEnrollmentRecord(record,expected,now){
  return keys(record,'accountCreatedAt,cohort,enrolledAt,environment,planId,requiredAt,source,state,uid')&&
    record.environment===environment&&record.uid===expected.uid&&record.planId===expected.planId&&
    record.accountCreatedAt===expected.accountCreatedAt&&record.cohort===expected.cohort&&
    record.requiredAt===expected.requiredAt&&record.state==='awaiting-age'&&
    timeOK(record.enrolledAt)&&record.enrolledAt<=now&&record.enrolledAt>=record.accountCreatedAt&&
    (record.source==='automatic'?record.enrolledAt>=record.requiredAt:
      record.source==='voluntary'&&record.enrolledAt<record.requiredAt);
}

// Store accepts only the isolated test environment. Actual account creation
// date comes from the trusted adapter; the handler never takes a UID or dates
// from the client. Repeated logins do not create duplicate registrations.
export function createEnrollmentTestService({store,readAccount,enabled=()=>false,now=()=>Date.now()}){
  if(store?.environment!==environment||typeof store.transaction!=='function'||
    typeof readAccount!=='function'||typeof enabled!=='function')throw Error('Enrollment rehearsal requires isolated storage');
  return async function enroll(uid,action='status'){
    if(!uidOK(uid)||!['status','ensure','voluntary'].includes(action))return result('unavailable');
    // Disabled by default: no reads, no writes, no provider calls.
    if(!enabled())return result('off');
    try{
      const account=accountFromAdminRecord(await readAccount(uid),uid);
      if(!account)return result('unavailable');
      return await store.transaction(async tx=>{
        if(!enabled())return result('off');
        const plan=await tx.readPlan();
        const at=now(),decision=classifyEnrollmentTest(plan,account,at);
        if(!['notice','grace','required'].includes(decision.state))return decision;
        if(await tx.isClosed(uid)!==false)return result('support-only');
        const previous=await tx.readEnrollment(uid);
        const expected={uid,planId:plan.planId,accountCreatedAt:account.createdAt,cohort:decision.cohort,requiredAt:decision.requiredAt};
        if(previous!=null&&!validEnrollmentRecord(previous,expected,at))return result('review');
        // Registration is not a proof. Even a recorded entry still awaits the
        // separate provider and server-side grant; nothing unlocks here.
        const extra={cohort:decision.cohort,required:decision.required,requiredAt:decision.requiredAt,enrolled:previous!=null};
        if(!account.emailVerified)return result(decision.required||action==='voluntary'?'confirm-email':decision.state,extra);
        if(previous!=null)return result(decision.state,extra);
        if(action==='status'||(!decision.required&&action!=='voluntary'))return result(decision.state,extra);
        tx.createEnrollment(uid,{...expected,environment,state:'awaiting-age',enrolledAt:at,source:decision.required?'automatic':'voluntary'});
        return result(decision.state,{...extra,enrolled:true});
      });
    }catch{return result('unavailable');}
  };
}

// Rehearsal adapter for future authenticated registration/login. No HTTP
// export in index.mjs: no way to call this against the public network.
export function createEnrollmentTestHandler({verify,service}){
  if(typeof verify!=='function'||typeof service!=='function')throw Error('Missing trusted adapters');
  return async request=>{
    if(request?.method!=='POST'||!keys(request.body,'action')||!['status','ensure','voluntary'].includes(request.body.action))return {status:400,body:result('unavailable')};
    try{
      const identity=await verify(request);
      if(!uidOK(identity?.uid)||identity.appCheck!==true)return {status:403,body:result('unavailable')};
      return {status:200,body:await service(identity.uid,request.body.action)};
    }catch{return {status:503,body:result('unavailable')};}
  };
}
