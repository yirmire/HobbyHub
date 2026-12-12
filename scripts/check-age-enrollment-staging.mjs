// Read-only operational check. Output only coarse security findings.
import {readFileSync} from 'node:fs';
const project='hubbyhub-98c71',database='hobbyhub-age-enrollment',region='southamerica-east1';
const identity='hobbyhub-age-enrollment@'+project+'.iam.gserviceaccount.com';
const service='hobbyhubageenrollment';
const role='projects/'+project+'/roles/hobbyHubAgeEnrollmentStore';
const token=process.env.HOBBYHUB_PREFLIGHT_ACCESS_TOKEN;
if(!token){console.error('Existing authorized access token required in process environment.');process.exit(2);}
const dbBase='https://firestore.googleapis.com/v1/projects/'+project+'/databases/'+database;
const firestoreRoot=dbBase+'/documents/artifacts/'+project+'/';
const rulesBase='https://firebaserules.googleapis.com/v1/projects/'+project;
const projectBase='https://cloudresourcemanager.googleapis.com/v1/projects/'+project;
async function request(url,body){
  const res=await fetch(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000),redirect:'error'});
  if(!res.ok)throw Error('Read failed: HTTP '+res.status);
  return res.json();
}
const normalize=text=>text.replace(/\r\n/g,'\n').trim();
const equalSet=(actual,expected)=>Array.isArray(actual)&&actual.length===expected.length&&expected.every(v=>actual.includes(v));
try{
  const [db,config,entries,f,iam,run,projectIam,customRole,release,mainConfig]=await Promise.all([
    request(dbBase),request(firestoreRoot+'ageEnrollmentConfig/rollout'),request(firestoreRoot+'ageEnrollments?pageSize=1'),
    request('https://cloudfunctions.googleapis.com/v2/projects/'+project+'/locations/'+region+'/functions/hobbyHubAgeEnrollment'),
    request('https://run.googleapis.com/v2/projects/'+project+'/locations/'+region+'/services/'+service+':getIamPolicy'),
    request('https://run.googleapis.com/v2/projects/'+project+'/locations/'+region+'/services/'+service),
    request(projectBase+':getIamPolicy',{options:{requestedPolicyVersion:3}}),
    request('https://iam.googleapis.com/v1/'+role),
    request(rulesBase+'/releases/cloud.firestore/'+database),
    request('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/artifacts/'+project+'/ageAccessConfig/rollout')
  ]);
  const rules=await request('https://firebaserules.googleapis.com/v1/'+release.rulesetName);
  const source=normalize(readFileSync(new URL('../firestore.age-live.rules',import.meta.url),'utf8'));
  const env=f.serviceConfig?.environmentVariables||{};
  const bindings=(projectIam.bindings||[]).filter(b=>b.members?.includes('serviceAccount:'+identity));
  const invokers=(iam.bindings||[]).filter(b=>b.role==='roles/run.invoker').flatMap(b=>b.members||[]);
  const fields=config.fields||{};
  const findings={
    isolatedDatabase:db.databaseEdition==='STANDARD'&&db.locationId===region&&db.type==='FIRESTORE_NATIVE'&&db.deleteProtectionState==='DELETE_PROTECTION_ENABLED',
    databasePlanOff:equalSet(Object.keys(fields),['environment','mode'])&&fields.environment?.stringValue==='transition-enrollment-live'&&fields.mode?.stringValue==='off',
    noAccountsEnrolled:!(entries.documents||[]).length,
    activePrivateFunction:f.state==='ACTIVE'&&f.serviceConfig?.serviceAccountEmail===identity&&
      run.invokerIamDisabled!==true&&!invokers.includes('allUsers')&&!invokers.includes('allAuthenticatedUsers'),
    runtimeOff:env.HOBBYHUB_AGE_ENROLLMENT_ENABLED==='false',
    noKaiSecrets:!(f.serviceConfig?.secretEnvironmentVariables||[]).length&&!(f.serviceConfig?.secretVolumes||[]).length,
    noPilotIdentifiers:!env.HOBBYHUB_KAI_LIVE_UIDS&&!env.HOBBYHUB_KAI_TEST_UIDS&&!env.HOBBYHUB_AUDIO_PILOT_UIDS&&!env.HOBBYHUB_GALLERY_PILOT_UIDS&&!env.HOBBYHUB_NOW_PILOT_UIDS,
    isolatedIdentity:bindings.length===1&&bindings[0].role===role&&
      bindings[0].condition?.expression==='resource.name == "projects/'+project+'/databases/'+database+'"'&&
      equalSet(customRole.includedPermissions,['datastore.databases.get','datastore.entities.get','datastore.entities.create']),
    noIdleInstances:(f.serviceConfig?.minInstanceCount||0)===0&&f.serviceConfig?.maxInstanceCount===1,
    clientRulesDenyAll:rules.source?.files?.length===1&&normalize(rules.source.files[0].content)===source,
    existingPilotUnchanged:mainConfig.fields?.mode?.stringValue==='pilot'&&mainConfig.fields?.pilotUids?.arrayValue?.values?.length===2
  };
  console.log(JSON.stringify(findings,null,2));
  if(Object.values(findings).some(v=>v!==true))process.exitCode=1;
}catch(error){
  console.error('Cannot verify staging:',/^Read failed: HTTP \d+$/.test(error?.message)?error.message:'Read or validation error');
  process.exitCode=2;
}
