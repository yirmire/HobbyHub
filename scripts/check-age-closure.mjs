import {collectPages} from './age-transition-inventory.mjs';
const project='hubbyhub-98c71';
const token=process.env.HOBBYHUB_PREFLIGHT_ACCESS_TOKEN;
if(!token||process.argv.length!==2){console.error('Authorized token required. Read-only review.');process.exit(2);}
const base=db=>'https://firestore.googleapis.com/v1/projects/'+project+'/databases/'+db+'/documents';
const root='artifacts/'+project+'/';
const uidOK=uid=>/^[A-Za-z0-9_-]{1,128}$/.test(uid||'');
async function request(url,body,missing=false){
 const response=await fetch(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000),redirect:'error'});
 if(missing&&response.status===404)return null;
 if(!response.ok)throw Error('Read failed: HTTP '+response.status);
 return response.json();
}
async function list(db,path,withStatus=false){
 return collectPages(async pageToken=>{
   const url=new URL(base(db)+'/'+root+path);
   url.searchParams.set('pageSize','1000');
   url.searchParams.set('fields','nextPageToken,documents(name'+(withStatus?',fields':'')+')');
   if(withStatus)url.searchParams.set('mask.fieldPaths','status');
   if(pageToken)url.searchParams.set('pageToken',pageToken);
   const page=await request(url);
   return {items:page.documents??[],nextPageToken:page.nextPageToken};
 });
}
function id(doc,path){
 const prefix='projects/'+project+'/databases/(default)/documents/'+root+path+'/';
 if(!doc.name?.startsWith(prefix)||!uidOK(doc.name.slice(prefix.length)))throw Error('Unexpected closure path');
 return doc.name.slice(prefix.length);
}
async function exists(db,path){
 return Boolean(await request(base(db)+'/'+root+path+'?fields=name',undefined,true));
}
async function references(db,collection,uid){
 const rows=await request(base(db)+'/'+root.slice(0,-1)+':runQuery',{
   structuredQuery:{select:{fields:[{fieldPath:'__name__'}]},from:[{collectionId:collection}],
    where:{fieldFilter:{field:{fieldPath:'uid'},op:'EQUAL',value:{stringValue:uid}}},limit:1001}
 });
 if(!Array.isArray(rows))throw Error('Invalid query response');
 const docs=rows.filter(row=>row.document).map(row=>row.document.name);
 if(docs.length>1000)throw Error('Reference review limit exceeded');
 const prefix='projects/'+project+'/databases/'+db+'/documents/'+root+collection+'/';
 if(docs.some(name=>!name?.startsWith(prefix)))throw Error('Unexpected reference');
 const names=docs.map(name=>name.slice(prefix.length));
 return {sessions:names.filter(name=>name.startsWith('session-')).length,
   challenges:names.filter(name=>name.startsWith('challenge-')).length,
   unknown:names.filter(name=>!name.startsWith('session-')&&!name.startsWith('challenge-')).length};
}
try{
 const [requests,closures]=await Promise.all([list('(default)','accountClosureRequests',true),list('(default)','closedAccounts')]);
 const closed=new Set(closures.map(doc=>id(doc,'closedAccounts')));
 const statuses={received:0,verified:0,blocked:0,completed:0};
 const review=new Set(closed);
 const requestIds=new Set();
 let inconsistent=0;
 for(const doc of requests){
   const uid=id(doc,'accountClosureRequests'),status=doc.fields?.status?.stringValue;
   if(!Object.hasOwn(statuses,status))throw Error('Unexpected status');
   statuses[status]++;requestIds.add(uid);
   if(['blocked','completed'].includes(status)){review.add(uid);if(!closed.has(uid))inconsistent++;}
   else if(closed.has(uid))inconsistent++;
 }
 if(review.size>100)throw Error('Review limit exceeded');
 const totals={accountsReviewed:review.size,socialRecords:0,liveRecords:0,enrollmentRecords:0,testRecords:0,testPreviousAttempts:0,
   liveSessionReferences:0,liveChallengeReferences:0,testSessionReferences:0,testChallengeReferences:0,unknownReferences:0,accountsWithAgeRecords:0};
 for(const uid of review){
   const paths=[
    ['(default)','ageAccessGrants'],['(default)','ageAccessSync'],['(default)','ageTransitionGrace'],
    ['hobbyhub-age-live','ageAssuranceLive'],['hobbyhub-age-live','ageAssuranceInvitations'],
    ['hobbyhub-age-enrollment','ageEnrollments'],['hobbyhub-age-enrollment','ageEnrollmentPilot'],
    ['hobbyhub-age-test','ageAssuranceTests']
   ];
   const docs=await Promise.all(paths.map(([db,collection])=>exists(db,collection+'/'+uid)));
   const [live,test,history]=await Promise.all([
    references('hobbyhub-age-live','ageAssuranceLiveReferences',uid),
    references('hobbyhub-age-test','ageAssuranceTestReferences',uid),
    list('hobbyhub-age-test','ageAssuranceTests/'+uid+'/previousAttempts')
   ]);
   totals.socialRecords+=docs.slice(0,3).filter(Boolean).length;
   totals.liveRecords+=docs.slice(3,5).filter(Boolean).length;
   totals.enrollmentRecords+=docs.slice(5,7).filter(Boolean).length;
   totals.testRecords+=Number(docs[7]);totals.testPreviousAttempts+=history.length;
   totals.liveSessionReferences+=live.sessions;totals.liveChallengeReferences+=live.challenges;
   totals.testSessionReferences+=test.sessions;totals.testChallengeReferences+=test.challenges;
   totals.unknownReferences+=live.unknown+test.unknown;
   if(docs.some(Boolean)||history.length||Object.values(live).some(Boolean)||Object.values(test).some(Boolean))totals.accountsWithAgeRecords++;
 }
 console.log(JSON.stringify({readOnly:true,requests:statuses,closedMarkers:closed.size,markersWithoutRequest:[...closed].filter(uid=>!requestIds.has(uid)).length,inconsistent,...totals,
   providerRevocationConfirmed:false,deletionAuthorized:false},null,2));
 if(inconsistent||totals.unknownReferences)process.exitCode=1;
}catch(error){
 console.error('Closure review unavailable:',/^Read failed: HTTP \d+$/.test(error?.message)?error.message:'read or validation error');process.exitCode=2;
}
