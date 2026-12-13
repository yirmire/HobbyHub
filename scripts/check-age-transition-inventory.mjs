import {assessGraceInventory,collectPages,proposedPlan} from './age-transition-inventory.mjs';
const project='hubbyhub-98c71';
const token=process.env.HOBBYHUB_PREFLIGHT_ACCESS_TOKEN;
if(!token||process.argv.length!==2){console.error('Provide an existing authorized access token in the process environment. This utility is read-only.');process.exit(2);}
const root='https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/artifacts/'+project+'/';
async function request(url){
 const response=await fetch(url,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(20000),redirect:'error'});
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
try{
 const [first,closed]=await Promise.all([accounts(),documents('closedAccounts')]);
 const markerDocs=await documents('ageTransitionGrace',true);
 const [second,closedAgain,markersAgain]=await Promise.all([accounts(),documents('closedAccounts'),documents('ageTransitionGrace',true)]);
 const result=assessGraceInventory({plan:proposedPlan,first,second,
  closedFirst:closed.map(doc=>idOf(doc,'closedAccounts')),closedSecond:closedAgain.map(doc=>idOf(doc,'closedAccounts')),
  markers:markerDocs.map(doc=>[idOf(doc,'ageTransitionGrace'),markerFields(doc)]),markersSecond:markersAgain.map(doc=>[idOf(doc,'ageTransitionGrace'),markerFields(doc)])});
 console.log(JSON.stringify(result,null,2));
 if(!result.stable||result.invalidMarkers||result.unexpectedMarkers)process.exitCode=1;
}catch(error){
 console.error('Inventory unavailable:',/^Read failed: HTTP \d+$/.test(error?.message)?error.message:'read or validation error');process.exitCode=2;
}
