import {readFileSync} from 'node:fs';
import {proposedPlan} from './age-transition-inventory.mjs';

const project='hubbyhub-98c71';
const site='https://www.hobbyhub.app.br';
const token=process.env.HOBBYHUB_PREFLIGHT_ACCESS_TOKEN;
const candidateEmail=process.env.HOBBYHUB_SIGNUP_TEST_EMAIL?.trim().toLowerCase();
if(!token||process.argv.length!==2){
 console.error('An existing authorized token is required. This check is read-only.');
 process.exit(2);
}
async function get(url,credential=null){
 const response=await fetch(url,{
   headers:credential?{Authorization:'Bearer '+credential}:{'Cache-Control':'no-cache'},
   redirect:'error',signal:AbortSignal.timeout(20000)
 });
 if(!response.ok)throw Error('Read failed: HTTP '+response.status);
 return response;
}
async function checkCandidateAvailability(email){
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw Error('Invalid candidate email');
 const url='https://identitytoolkit.googleapis.com/v1/projects/'+project+'/accounts:lookup?fields=users(localId)';
 const response=await fetch(url,{
   method:'POST',
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify({email:[email]}),
   redirect:'error',signal:AbortSignal.timeout(20000)
 });
 if(!response.ok)throw Error('Read failed: HTTP '+response.status);
 const data=await response.json();
 if(!data||typeof data!=='object'||Array.isArray(data)||
    (data.users!==undefined&&!Array.isArray(data.users)))throw Error('Invalid account lookup');
 return (data.users??[]).length===0;
}
async function proveMissingAnonymousAccess(){
 const response=await fetch('https://southamerica-east1-'+project+'.cloudfunctions.net/hobbyHubAgeLive',{
  method:'POST',headers:{'Content-Type':'application/json'},body:'{"action":"status"}',
  redirect:'error',signal:AbortSignal.timeout(20000)
 });
 return response.status===401;
}
try{
 const fields='signIn(email,allowDuplicateEmails),authorizedDomains';
 const configUrl='https://identitytoolkit.googleapis.com/admin/v2/projects/'+project+'/config?fields='+encodeURIComponent(fields);
 const cacheBust='?signup-readiness='+Date.now();
 const [config,app,notice,terms,privacy,anonymousDenied,candidateEmailAvailable]=await Promise.all([
   get(configUrl,token).then(r=>r.json()),
   get(site+'/app.js'+cacheBust).then(r=>r.text()),
   get(site+'/seguranca-etaria.html'+cacheBust).then(r=>r.text()),
   get(site+'/termos.html'+cacheBust).then(r=>r.ok),
   get(site+'/privacidade.html'+cacheBust).then(r=>r.ok),
   proveMissingAnonymousAccess(),
   candidateEmail?checkCandidateAvailability(candidateEmail):Promise.resolve(null)
 ]);
 const localApp=readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 const dates=[proposedPlan.noticeAt,proposedPlan.newAccountAt,proposedPlan.existingDeadline];
 const publishedDates=[...notice.matchAll(/<time datetime="([^"]+)"/g)].map(match=>Date.parse(match[1]));
 const checks={
   emailPasswordEnabled:config.signIn?.email?.enabled===true&&config.signIn.email.passwordRequired===true,
   duplicateEmailsDisallowed:config.signIn?.allowDuplicateEmails!==true,
   officialDomainAuthorized:config.authorizedDomains?.includes(new URL(site).hostname)===true,
   publicVersionMatchesRepository:app.replace(/\r\n/g,'\n')===localApp,
   verificationContinueUrlConfigured:app.includes("url:'https://www.hobbyhub.app.br/'"),
   generalTransitionOff:app.includes('const ageTransitionClientEnabled=false; // AGE_TRANSITION_CLIENT_SWITCH'),
   calendarMatchesNotice:dates.every(date=>publishedDates.includes(date)),
   assistanceAndPrivacyLinksAvailable:terms&&privacy&&notice.includes('id="direitos"'),
   liveDeniesAnonymousRequest:anonymousDenied,
   ...(candidateEmailAvailable!==null?{candidateEmailAvailable}:{})
 };
 console.log(JSON.stringify({readOnly:true,checks,preflightPassed:Object.values(checks).every(Boolean),
   newProductionSignupValidated:false,activationAuthorized:false},null,2));
 if(!Object.values(checks).every(Boolean))process.exitCode=1;
}catch(error){
 console.error('Signup readiness unavailable:',/^Read failed: HTTP \d+$/.test(error?.message)?error.message:'read or validation error');
 process.exitCode=2;
}
