// Production enrollment staging. No Kai key, provider call or age grant.
// The dedicated database holds pending enrollments only.
const project='hubbyhub-98c71';
const database='hobbyhub-age-enrollment';
const environment='transition-enrollment-live';
const uidOK=uid=>typeof uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(uid);
const timeOK=value=>Number.isSafeInteger(value)&&value>=0;
const exact=(value,expected)=>Boolean(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===expected);
const state=(name,details={})=>({state:name,...details});

export function validLiveEnrollmentPlan(plan){
  if(plan?.environment!==environment)return false;
  if(plan.mode==='off')return exact(plan,'environment,mode');
  return plan.mode==='scheduled'&&exact(plan,'environment,existingDeadline,mode,newAccountAt,noticeAt,planId')&&
    typeof plan.planId==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(plan.planId)&&
    [plan.noticeAt,plan.newAccountAt,plan.existingDeadline].every(timeOK)&&
    plan.noticeAt<plan.newAccountAt&&plan.newAccountAt<plan.existingDeadline;
}

// Account data from the authenticated self lookup, never client fields or an
// admin lookup across all members. Keep only the values needed for enrollment.
export function accountFromSelfLookup(decoded,record,now=Date.now()){
  if(!uidOK(decoded?.uid)||record?.localId!==decoded.uid||record.disabled===true||
    typeof record.createdAt!=='string'||!/^[0-9]{1,16}$/.test(record.createdAt)||
    !Number.isSafeInteger(decoded.auth_time)||
    (record.validSince!==undefined&&(!/^[0-9]+$/.test(String(record.validSince))||Number(record.validSince)>decoded.auth_time)))return null;
  const createdAt=Number(record.createdAt);
  if(!timeOK(createdAt)||createdAt>now)return null;
  return {uid:decoded.uid,createdAt,emailVerified:decoded.email_verified===true&&record.emailVerified===true};
}

export function createLiveEnrollmentStore(db,projectId){
  if(projectId!==project||db?.databaseId!==database)throw Error('Enrollment database must be isolated');
  const root=db.collection('artifacts').doc(project);
  const schedule=root.collection('ageEnrollmentConfig').doc('rollout');
  const entries=root.collection('ageEnrollments');
  return {environment,async transaction(uid,fn){
    if(!uidOK(uid))throw Error('Invalid account');
    return db.runTransaction(tx=>fn({
      readPlan:async()=>(await tx.get(schedule)).data()||null,
      readEnrollment:async()=>(await tx.get(entries.doc(uid))).data()||null,
      createEnrollment:record=>tx.create(entries.doc(uid),record)
    }));
  }};
}

function validEntry(record,expected,at){
  return exact(record,'accountCreatedAt,cohort,enrolledAt,environment,planId,requiredAt,source,state,uid')&&
    Object.entries(expected).every(([k,v])=>record[k]===v)&&record.state==='awaiting-age'&&
    timeOK(record.enrolledAt)&&record.enrolledAt>=record.accountCreatedAt&&record.enrolledAt<=at&&
    (record.source==='automatic'?record.enrolledAt>=record.requiredAt:
      record.source==='voluntary'&&record.enrolledAt<record.requiredAt);
}

export function createLiveEnrollmentService({store,enabled=()=>false,now=()=>Date.now()}){
  if(store?.environment!==environment||typeof store.transaction!=='function'||typeof enabled!=='function')throw Error('Invalid enrollment storage');
  return async function enrollment(account,action){
    if(enabled()!==true)return state('off');
    const at=now();
    if(!uidOK(account?.uid)||!timeOK(account.createdAt)||account.createdAt>at||
      typeof account.emailVerified!=='boolean'||account.active!==true||
      !['status','ensure','voluntary'].includes(action))return state('unavailable');
    return store.transaction(account.uid,async tx=>{
      if(enabled()!==true)return state('off');
      const plan=await tx.readPlan();
      if(!validLiveEnrollmentPlan(plan))return state('unavailable');
      if(plan.mode==='off')return state('off');
      const moment=now();
      if(!timeOK(moment)||moment<account.createdAt)return state('unavailable');
      if(moment<plan.noticeAt)return state('not-open');
      const cohort=account.createdAt>=plan.newAccountAt?'new':'existing';
      const requiredAt=cohort==='new'?plan.newAccountAt:plan.existingDeadline;
      const required=moment>=requiredAt;
      const stage=required?'required':moment<plan.newAccountAt?'notice':'grace';
      const expected={uid:account.uid,environment,planId:plan.planId,accountCreatedAt:account.createdAt,cohort,requiredAt};
      const entry=await tx.readEnrollment();
      if(entry&&!validEntry(entry,expected,moment))return state('review');
      const details={cohort,required,requiredAt,enrolled:Boolean(entry)};
      if(!account.emailVerified)return state(required||action==='voluntary'?'confirm-email':stage,details);
      if(entry||action==='status'||(!required&&action!=='voluntary'))return state(stage,details);
      if(enabled()!==true)return state('off');
      tx.createEnrollment({...expected,state:'awaiting-age',enrolledAt:moment,source:required?'automatic':'voluntary'});
      return state(stage,{...details,enrolled:true});
    });
  };
}

export function liveEnrollmentHandler({enabled=()=>false,verify,serviceFor}){
  if(typeof verify!=='function'||typeof serviceFor!=='function')throw Error('Missing production enrollment adapters');
  return async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    // No Auth/App Check lookups, Firestore operations or provider calls when off.
    if(enabled()!==true)return res.status(200).json(state('off'));
    if(req.method!=='POST')return res.status(405).json(state('unavailable'));
    const token=req.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
    const appToken=req.get('X-Firebase-AppCheck');
    if(!token)return res.status(401).json(state('unavailable'));
    if(!appToken)return res.status(403).json(state('unavailable'));
    if(!exact(req.body,'action')||!['status','ensure','voluntary'].includes(req.body.action))return res.status(400).json(state('unavailable'));
    try{
      const account=await verify(token,appToken);
      if(!account||account.active!==true)return res.status(403).json(state('unavailable'));
      const response=await serviceFor()(account,req.body.action);
      return res.status(response?.state==='unavailable'?503:200).json(response);
    }catch{return res.status(503).json(state('unavailable'));}
  };
}
