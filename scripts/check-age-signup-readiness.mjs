import {readFileSync} from 'node:fs';
import {proposedPlan} from './age-transition-inventory.mjs';

const project='hubbyhub-98c71';
const site='https://www.hobbyhub.app.br';
const token=process.env.HOBBYHUB_PREFLIGHT_ACCESS_TOKEN;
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
 const [config,app,notice,terms,privacy,anonymousDenied]=await Promise.all([
   get(configUrl,token).then(r=>r.json()),
   get(site+'/app.js'+cacheBust).then(r=>r.text()),
   get(site+'/seguranca-etaria.html'+cacheBust).then(r=>r.text()),
   get(site+'/termos.html'+cacheBust).then(r=>r.ok),
   get(site+'/privacidade.html'+cacheBust).then(r=>r.ok),
   proveMissingAnonymousAccess()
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
   liveDeniesAnonymousRequest:anonymousDenied
 };
 console.log(JSON.stringify({readOnly:true,checks,preflightPassed:Object.values(checks).every(Boolean),
   newProductionSignupValidated:false,activationAuthorized:false},null,2));
 if(!Object.values(checks).every(Boolean))process.exitCode=1;
}catch(error){
 console.error('Signup readiness unavailable:',/^Read failed: HTTP \d+$/.test(error?.message)?error.message:'read or validation error');
 process.exitCode=2;
}
