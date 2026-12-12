import {assessAgePilot,socialFunctions,liveFunctions} from './age-rollout-preflight.mjs';
const project='hubbyhub-98c71';
const region='southamerica-east1';
const root='artifacts/'+project+'/';
const token=process.env.HOBBYHUB_PREFLIGHT_ACCESS_TOKEN;
const emails=process.argv.slice(2);
if(!token||emails.length===0||emails.length>25||new Set(emails.map(e=>e.toLowerCase())).size!==emails.length){
  console.error('Provide an existing authorized access token via the environment and distinct pilot emails as arguments.');
  process.exit(2);
}
async function read(url,body,missing=false){
  const response=await fetch(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000),redirect:'error'});
  if(missing&&response.status===404)return null;
  if(!response.ok)throw Error('Read failed: HTTP '+response.status);
  return response.json();
}
function decode(value){
  if(Object.hasOwn(value,'stringValue'))return value.stringValue;
  if(Object.hasOwn(value,'booleanValue'))return value.booleanValue;
  if(Object.hasOwn(value,'integerValue'))return Number(value.integerValue);
  if(Object.hasOwn(value,'arrayValue'))return (value.arrayValue.values||[]).map(decode);
  if(Object.hasOwn(value,'mapValue'))return fields(value.mapValue.fields);
  return null;
}
function fields(value){return Object.fromEntries(Object.entries(value||{}).map(([k,v])=>[k,decode(v)]));}
async function document(database,path){
  const d=await read('https://firestore.googleapis.com/v1/projects/'+project+'/databases/'+database+'/documents/'+root+path,undefined,true);
  return d?fields(d.fields):null;
}
try{
  const config=await document('(default)','ageAccessConfig/rollout');
  const users=(await read('https://identitytoolkit.googleapis.com/v1/projects/'+project+'/accounts:lookup',{email:emails})).users||[];
  const participants=await Promise.all(emails.map(async email=>{
    const found=users.filter(u=>u.email?.toLowerCase()===email.toLowerCase());
    if(found.length!==1||!/^[A-Za-z0-9_-]{1,128}$/.test(found[0].localId||''))throw Error('Account lookup failed');
    const u=found[0],uid=u.localId;
    const [live,mirror,invitation,closed]=await Promise.all([
      document('hobbyhub-age-live','ageAssuranceLive/'+uid),document('(default)','ageAccessGrants/'+uid),
      document('hobbyhub-age-live','ageAssuranceInvitations/'+uid),document('(default)','closedAccounts/'+uid)
    ]);
    return {uid,emailVerified:u.emailVerified===true,enabled:u.disabled!==true,live,mirror,invitation,closed:closed!==null};
  }));
  const functions=Object.fromEntries(await Promise.all([...socialFunctions,...liveFunctions].map(async name=>{
    const f=await read('https://cloudfunctions.googleapis.com/v2/projects/'+project+'/locations/'+region+'/functions/'+name);
    const env=f.serviceConfig?.environmentVariables||{};
    return [name,{active:f.state==='ACTIVE',ageChecks:env.HOBBYHUB_AGE_ACCESS_CHECKS_ENABLED==='true',members:(env.HOBBYHUB_KAI_LIVE_UIDS||'').split(',').map(s=>s.trim()).filter(Boolean)}];
  })));
  // Output only boolean findings and ordinal participant numbers, no identifiers
  // or raw documents, secret values, provider IDs or evidence.
  const result=assessAgePilot({config,participants,functions});
  console.log(JSON.stringify(result,null,2));
  if(!result.readyForOperatorReview)process.exitCode=1;
}catch(error){
  console.error('Preflight could not establish readiness:',/^Read failed: HTTP \d+$/.test(error?.message)?error.message:'Read or validation error');
  process.exitCode=2;
}
