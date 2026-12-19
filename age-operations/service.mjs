import {publicLaunchSummary} from './launch-monitor.mjs';

const cap=100001;
const states=['verified_adult_live','pending','not_confirmed'];
const project='hubbyhub-98c71';
const validCount=n=>Number.isSafeInteger(n)&&n>=0&&n<=cap;

async function count(query){
 const result=(await query.limit(cap).count().get()).data().count;
 if(!validCount(result))throw Error('Invalid count');
 return result;
}
export function createAgeOperationsSnapshot(live,enrollment,{now=()=>Date.now(),launch}={}){
 if(live.databaseId!=='hobbyhub-age-live'||enrollment.databaseId!=='hobbyhub-age-enrollment')throw Error('Invalid database');
 let pending,cached;
 return async()=>{
  const at=now();
  if(cached&&at-cached.asOf<60000&&at>=cached.asOf)return cached;
  if(pending)return pending;
  pending=(async()=>{
   const records=live.collection('artifacts').doc(project).collection('ageAssuranceLive');
   const entries=enrollment.collection('artifacts').doc(project).collection('ageEnrollments');
   const [total,verified,pendingCount,notConfirmed,valid,expired,enrolled,launchSummary]=await Promise.all([
    count(records),...states.map(s=>count(records.where('state','==',s))),
    count(records.where('grant.validUntil','>',at)),count(records.where('grant.validUntil','<=',at)),
    count(entries),launch?.(at).catch(()=>null)
   ]);
   const values={total,verified,pending:pendingCount,notConfirmed,valid,expired,enrolled};
   cached=Object.freeze({asOf:at,...values,capped:Object.values(values).some(n=>n===cap),...(launch?{launch:launchSummary}:{})});
   return cached;
  })();
  try{return await pending;}finally{pending=undefined;}
 };
}

// Only explicit actions, authenticated operator and App Check. No per-user
// lookup, raw result, write, provider invocation or user-selected query.
export function ageOperationsHandler({authorize,snapshot}){
 return async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const fail=status=>res.status(status).json({error:'unavailable'});
  if(req.method!=='POST')return fail(405);
  const token=req.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
  const appToken=req.get('X-Firebase-AppCheck');
  if(!token)return fail(401);
  if(!appToken)return fail(403);
  const b=req.body;
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==1||!['access','summary'].includes(b.action))return fail(400);
  try{
   if(!await authorize(token,appToken))return fail(403);
   if(b.action==='access')return res.status(200).json({authorized:true});
   const s=await snapshot();
   // Explicit allowlist: never serialize a record or an arbitrary object.
   const {asOf,total,verified,pending,notConfirmed,valid,expired,enrolled,capped}=s;
   if(!Number.isSafeInteger(asOf)||asOf<0||![total,verified,pending,notConfirmed,valid,expired,enrolled].every(validCount)||typeof capped!=='boolean')return fail(503);
   return res.status(200).json({asOf,total,verified,pending,notConfirmed,valid,expired,enrolled,capped,
    ...(Object.hasOwn(s,'launch')?{launch:publicLaunchSummary(s.launch)}:{})
   });
  }catch{return fail(503);}
 };
}
