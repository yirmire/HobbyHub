import {graceRecoveryCandidate,recoverGrace,sameScheduledPlan} from './age-grace-recovery.mjs';
import {assessGraceInventory,collectPages,proposedPlan} from './age-transition-inventory.mjs';
const project='hubbyhub-98c71';
const token=process.env.HOBBYHUB_PREFLIGHT_ACCESS_TOKEN;
const apply=process.argv[2]==='--apply-grace';
if(!token||process.argv.length>(apply?3:2)){console.error('Provide an existing authorized access token in the process environment. Default mode is read-only.');process.exit(2);}
const root='https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/artifacts/'+project+'/';
async function request(url,body){
 const response=await fetch(url,{method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{}),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},signal:AbortSignal.timeout(20000),redirect:'error'});
 if(!response.ok)throw Error('Read failed: HTTP '+response.status);
 return response.json();
}
async function accounts(){
 return collectPages(async nextPageToken=>{
  const url=new URL('https://identitytoolkit.googleapis.com/v1/projects/'+project+'/accounts:batchGet');
  url.searchParams.set('maxResults','1000');
  // Explicit projection: never retrieve email addresses, passwords, names, provider data or hashes.
  url.searchParams.set('fields','nextPageToken,users(localId,createdAt,disabled,emailVerified)');
  if(nextPageToken)url.searchParams.set('nextPageToken',nextPageToken);
  const page=await request(url);
  return {items:page.users??[],nextPageToken:page.nextPageToken};
 });
}
function idOf(doc,collection){
 const prefix='projects/'+project+'/databases/(default)/documents/artifacts/'+project+'/'+collection+'/';
 if(typeof doc.name!=='string'||!doc.name.startsWith(prefix))throw Error('Unexpected document path');
 return doc.name.slice(prefix.length);
}
async function documents(collection,includeFields=false){
 return collectPages(async pageToken=>{
  const url=new URL(root+collection);
  url.searchParams.set('pageSize','1000');
  url.searchParams.set('fields','nextPageToken,documents(name'+(includeFields?',fields':'')+')');
  if(pageToken)url.searchParams.set('pageToken',pageToken);
  const result=await request(url);
  return {items:result.documents??[],nextPageToken:result.nextPageToken};
 });
}
function markerFields(doc){
 const data=doc.fields||{};
 return Object.fromEntries(Object.entries(data).map(([k,v])=>[k,v.stringValue??(v.integerValue!==undefined?Number(v.integerValue):null)]));
}

const socialDb='projects/'+project+'/databases/(default)';
const socialRoot=socialDb+'/documents/artifacts/'+project+'/';
const socialApi='https://firestore.googleapis.com/v1/'+socialDb+'/documents';
const enrollmentPlanUrl='https://firestore.googleapis.com/v1/projects/'+project+'/databases/hobbyhub-age-enrollment/documents/artifacts/'+project+'/ageEnrollmentConfig/rollout';
async function readEnrollmentPlan(){return markerFields(await request(enrollmentPlanUrl));}
async function lookupAccount(uid){
 const response=await request('https://identitytoolkit.googleapis.com/v1/projects/'+project+'/accounts:lookup?fields=users(localId,createdAt,disabled,emailVerified)',{localId:[uid]});
 return response.users?.length===1?response.users[0]:null;
}
async function recoverOne(uid){
 return recoverGrace({plan:proposedPlan,readEnrollmentPlan,lookupAccount,uid,transaction:async work=>{
   const {transaction}=await request(socialApi+':beginTransaction',{options:{readWrite:{}}});
   if(typeof transaction!=='string'||!transaction)throw Error('Missing transaction');
   let committed=false;
   try{
    const names=['ageTransitionConfig/rollout','closedAccounts/'+uid,'ageTransitionGrace/'+uid].map(path=>socialRoot+path);
    const records=await request(socialApi+':batchGet',{documents:names,transaction});
    if(!Array.isArray(records)||records.length!==names.length)throw Error('Incomplete transactional read');
    const byName=new Map(records.map(row=>[row.found?.name||row.missing,row.found||null]));
    if(!names.every(name=>byName.has(name)))throw Error('Invalid transactional read');
    const writes=[];
    const outcome=await work({
      plan:async()=>byName.get(names[0])?markerFields(byName.get(names[0])):null,
      closed:async()=>byName.get(names[1])!==null,
      marker:async()=>byName.get(names[2])?markerFields(byName.get(names[2])):null,
      create:(id,marker)=>{
        if(id!==uid||writes.length)throw Error('Invalid marker write');
        const fields=Object.fromEntries(Object.entries(marker).map(([k,v])=>[k,typeof v==='number'?{integerValue:String(v)}:{stringValue:v}]));
        writes.push({update:{name:names[2],fields},currentDocument:{exists:false}});
      }
    });
    if(writes.length){
      await request(socialApi+':commit',{transaction,writes});
      committed=true;
    }
    return outcome;
   }finally{
    if(!committed)await request(socialApi+':rollback',{transaction}).catch(()=>{});
   }
 }});
}

try{
 const [first,closed]=await Promise.all([accounts(),documents('closedAccounts')]);
 const markerDocs=await documents('ageTransitionGrace',true);
 const [second,closedAgain,markersAgain]=await Promise.all([accounts(),documents('closedAccounts'),documents('ageTransitionGrace',true)]);
 const result=assessGraceInventory({plan:proposedPlan,first,second,
  closedFirst:closed.map(doc=>idOf(doc,'closedAccounts')),closedSecond:closedAgain.map(doc=>idOf(doc,'closedAccounts')),
  markers:markerDocs.map(doc=>[idOf(doc,'ageTransitionGrace'),markerFields(doc)]),markersSecond:markersAgain.map(doc=>[idOf(doc,'ageTransitionGrace'),markerFields(doc)])});
 const [socialPlan,enrollmentPlan]=await Promise.all([request(root+'ageTransitionConfig/rollout').then(markerFields),readEnrollmentPlan()]);
 const plansMatch=sameScheduledPlan(proposedPlan,socialPlan)&&sameScheduledPlan(proposedPlan,enrollmentPlan);
 const withinWindow=Date.now()>=proposedPlan.noticeAt&&Date.now()<proposedPlan.existingDeadline;
 const recoveryReady=result.stable&&!result.invalidMarkers&&!result.unexpectedMarkers&&plansMatch&&withinWindow;
 if(!apply){
  console.log(JSON.stringify({...result,recovery:{candidates:result.missingMarkers,plansMatch,withinWindow,readyToApply:recoveryReady,writes:0}},null,2));
 }else{
  if(!recoveryReady)throw Error('Recovery preflight failed');
  const closedIds=new Set(closedAgain.map(doc=>idOf(doc,'closedAccounts')));
  const existing=new Map(markersAgain.map(doc=>[idOf(doc,'ageTransitionGrace'),markerFields(doc)]));
  const pending=second.filter(account=>graceRecoveryCandidate(proposedPlan,account,closedIds.has(account.localId),existing.get(account.localId)??null).state==='missing');
  if(pending.length>100)throw Error('Recovery batch exceeds limit');
  const counts={created:0,covered:0,ineligible:0,review:0};
  for(const account of pending){
    const status=await recoverOne(account.localId);
    counts[status]++;
    if(status==='review')break;
  }
  console.log(JSON.stringify({recovery:counts,activationAuthorized:false},null,2));
  if(counts.review)process.exitCode=1;
 }
 if(!result.stable||result.invalidMarkers||result.unexpectedMarkers)process.exitCode=1;
}catch(error){
 console.error('Inventory unavailable:',/^Read failed: HTTP \d+$/.test(error?.message)?error.message:'read or validation error');process.exitCode=2;
}
