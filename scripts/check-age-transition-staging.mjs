// Read-only production check for the disabled bridge and transition rules.
import {readFileSync} from 'node:fs';
import {socialFunctions,liveFunctions} from './age-rollout-preflight.mjs';
const project='hubbyhub-98c71',region='southamerica-east1',database='hobbyhub-age-enrollment';
const token=process.env.HOBBYHUB_PREFLIGHT_ACCESS_TOKEN;
if(!token){console.error('Existing authorized access token required in process environment.');process.exit(2);}
const dbBase='https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/artifacts/'+project+'/';
const rulesBase='https://firebaserules.googleapis.com/v1/projects/'+project;
const role='projects/'+project+'/roles/hobbyHubAgeEnrollmentReader';
async function request(url,body){
  const res=await fetch(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000),redirect:'error'});
  if(!res.ok)throw Error('Read failed: HTTP '+res.status);
  return res.json();
}
const normalize=text=>text.replace(/\r\n/g,'\n').trim();
const setEqual=(a,b)=>Array.isArray(a)&&a.length===b.length&&b.every(v=>a.includes(v));
try{
  const [plan,grace,release,iam,customRole,syncIam,...functions]=await Promise.all([
    request(dbBase+'ageTransitionConfig/rollout'),request(dbBase+'ageTransitionGrace?pageSize=1'),
    request(rulesBase+'/releases/cloud.firestore'),
    request('https://cloudresourcemanager.googleapis.com/v1/projects/'+project+':getIamPolicy',{options:{requestedPolicyVersion:3}}),
    request('https://iam.googleapis.com/v1/'+role),
    request('https://run.googleapis.com/v2/projects/'+project+'/locations/'+region+'/services/syncageaccessgrant:getIamPolicy'),
    ...[...liveFunctions,...socialFunctions].map(name=>request('https://cloudfunctions.googleapis.com/v2/projects/'+project+'/locations/'+region+'/functions/'+name))
  ]);
  const ruleset=await request('https://firebaserules.googleapis.com/v1/'+release.rulesetName);
  const rules=normalize(ruleset.source.files[0].content);
  const local=normalize(readFileSync(new URL('../firestore.rules',import.meta.url),'utf8'));
  const bindings=(iam.bindings||[]).filter(b=>b.role===role);
  const expected=['serviceAccount:hobbyhub-age-live@'+project+'.iam.gserviceaccount.com','serviceAccount:hobbyhub-age-sync@'+project+'.iam.gserviceaccount.com'];
  const syncInvokers=(syncIam.bindings||[]).filter(b=>b.role==='roles/run.invoker').flatMap(b=>b.members||[]);
  const findings={
    socialScheduleOff:setEqual(Object.keys(plan.fields||{}),['environment','mode'])&&
      plan.fields?.environment?.stringValue==='transition-enrollment-live'&&plan.fields?.mode?.stringValue==='off',
    noGraceMarkers:!(grace.documents||[]).length,
    compiledTransitionOff:rules.includes('return false; // AGE_TRANSITION_SWITCH')&&rules.includes('return true; // AGE_ACCESS_SWITCH')&&rules===local,
    allTwelveFunctionsActive:functions.length===12&&functions.every(f=>f.state==='ACTIVE'),
    allBridgeFlagsOff:functions.every(f=>f.serviceConfig?.environmentVariables?.HOBBYHUB_AGE_ENROLLMENT_KAI_ENABLED==='false'&&
      f.serviceConfig?.environmentVariables?.HOBBYHUB_AGE_TRANSITION_CHECKS_ENABLED==='false'&&
      f.serviceConfig?.environmentVariables?.HOBBYHUB_AGE_ENROLLMENT_ENABLED==='false'),
    enrollmentReadOnly:bindings.length===1&&setEqual(bindings[0].members,expected)&&
      bindings[0].condition?.expression==='resource.name == "projects/'+project+'/databases/'+database+'"'&&
      setEqual(customRole.includedPermissions,['datastore.databases.get','datastore.entities.get']),
    syncPrivate:setEqual(syncInvokers,['serviceAccount:hobbyhub-age-sync@'+project+'.iam.gserviceaccount.com'])
  };
  console.log(JSON.stringify(findings,null,2));
  if(Object.values(findings).some(v=>v!==true))process.exitCode=1;
}catch(error){
  console.error('Cannot verify transition staging:',/^Read failed: HTTP \d+$/.test(error?.message)?error.message:'Read or validation error');
  process.exitCode=2;
}
