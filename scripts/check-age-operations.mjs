/** Read-only deployment verification. No logs of IDs, tokens or configuration. */
const p='hubbyhub-98c71',r='southamerica-east1',name='hobbyHubAgeOperations';
const token=process.env.HOBBYHUB_PREFLIGHT_ACCESS_TOKEN;
if(!token){console.error('Existing authorized access token required.');process.exit(2);}
const sa='hobbyhub-age-operations@'+p+'.iam.gserviceaccount.com';
const role='projects/'+p+'/roles/hobbyHubAgeOperationsRead';
const expectedCondition='resource.name == "projects/'+p+'/databases/hobbyhub-age-live" || resource.name == "projects/'+p+'/databases/hobbyhub-age-enrollment"';
async function read(url,body){
 const result=await fetch(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!result.ok)throw Error('Read failed: '+result.status);
 return result.json();
}
try{
 const [f,policy,custom]=await Promise.all([
  read('https://cloudfunctions.googleapis.com/v2/projects/'+p+'/locations/'+r+'/functions/'+name),
  read('https://cloudresourcemanager.googleapis.com/v1/projects/'+p+':getIamPolicy',{options:{requestedPolicyVersion:3}}),
  read('https://iam.googleapis.com/v1/'+role)
 ]);
 const bindings=policy.bindings.filter(b=>b.members?.includes('serviceAccount:'+sa));
 const env=f.serviceConfig.environmentVariables||{};
 const url='https://'+r+'-'+p+'.cloudfunctions.net/'+name;
 const call=(headers={},body={action:'summary'})=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(30000)});
 const [anonymous,noApp,badAuth]=await Promise.all([call(),call({authorization:'Bearer invalid'}),call({authorization:'Bearer invalid','X-Firebase-AppCheck':'invalid'})]);
 const result={
  active:f.state==='ACTIVE'&&f.serviceConfig.serviceAccountEmail===sa,
  noKaiSecrets:!f.serviceConfig.secretEnvironmentVariables?.length&&!f.serviceConfig.secretVolumes?.length,
  scopedReadOnly:bindings.length===1&&bindings[0].role===role&&bindings[0].condition?.expression===expectedCondition&&custom.includedPermissions.slice().sort().join(',')==='datastore.entities.get,datastore.entities.list',
  exactOperatorConfigured:/^[A-Za-z0-9_-]{1,128}$/.test(env.HOBBYHUB_AGE_OPERATIONS_UID||''),
  boundedInstances:!f.serviceConfig.minInstanceCount&&f.serviceConfig.maxInstanceCount===1,
  anonymousDenied:anonymous.status===401,noAppDenied:[401,403].includes(noApp.status),invalidCredentialsDenied:[401,403].includes(badAuth.status),
  privateNoStore:anonymous.headers.get('cache-control')?.includes('no-store')===true
 };
 console.log(JSON.stringify(result,null,2));if(Object.values(result).some(x=>!x))process.exitCode=1;
}catch(error){console.error('Verification unavailable:',/^Read failed: \d+$/.test(error.message)?error.message:'request or validation error');process.exitCode=2;}
