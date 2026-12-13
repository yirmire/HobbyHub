import {prepareGraceMarker} from './age-transition-grace.mjs';
import {validLiveEnrollmentPlan} from '../functions/age-enrollment-live.mjs';
import {validTransitionGrace} from '../functions/age-access-policy.mjs';

export const proposedPlan=Object.freeze({
 environment:'transition-enrollment-live',mode:'scheduled',planId:'adaptacao-2027-01',
 noticeAt:Date.parse('2027-01-11T09:00:00-03:00'),
 newAccountAt:Date.parse('2027-01-25T09:00:00-03:00'),
 existingDeadline:Date.parse('2027-02-24T09:00:00-03:00')
});
const uidOK=uid=>typeof uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(uid);

function mapAccounts(accounts,now){
 const mapped=new Map();
 for(const row of accounts){
  if(!uidOK(row?.localId)||mapped.has(row.localId))throw Error('Invalid or duplicate account');
  if(typeof row.createdAt!=='string'||!/^\d{1,16}$/.test(row.createdAt)||
   !Number.isSafeInteger(Number(row.createdAt))||Number(row.createdAt)>now||
   (row.disabled!==undefined&&typeof row.disabled!=='boolean')||
   (row.emailVerified!==undefined&&typeof row.emailVerified!=='boolean'))throw Error('Invalid account metadata');
  mapped.set(row.localId,{localId:row.localId,createdAt:row.createdAt,disabled:row.disabled===true,emailVerified:row.emailVerified===true});
 }
 return mapped;
}
function mapUnique(entries,label){
 const mapped=new Map();
 for(const [id,value] of entries){
  if(!uidOK(id)||mapped.has(id))throw Error('Invalid or duplicate '+label);
  mapped.set(id,value);
 }
 return mapped;
}
const equal=(a,b)=>a.size===b.size&&[...a].every(([id,row])=>b.has(id)&&JSON.stringify(row)===JSON.stringify(b.get(id)));

// No mutations. Two bounded inventories must agree before counting eligibility.
// Comparison includes account creation date and current disabled/e-mail status;
// no identifier or record is returned to the caller.
export function assessGraceInventory({plan=proposedPlan,first,second,closedFirst,closedSecond,markers,markersSecond=markers,now=Date.now()}){
 if(!validLiveEnrollmentPlan(plan)||plan.mode!=='scheduled'||!Number.isSafeInteger(now)||now>=plan.existingDeadline)throw Error('Invalid planning window');
 const accounts=mapAccounts(first,now),recheck=mapAccounts(second,now);
 const closed1=mapUnique(closedFirst.map(id=>[id,true]),'closure');
 const closed2=mapUnique(closedSecond.map(id=>[id,true]),'closure');
 const existing=mapUnique(markers,'marker');
 const markerRecheck=mapUnique(markersSecond,'marker');
 const sameMarkers=existing.size===markerRecheck.size&&[...existing].every(([id,row])=>markerRecheck.has(id)&&JSON.stringify(Object.entries(row||{}).sort())===JSON.stringify(Object.entries(markerRecheck.get(id)||{}).sort()));
 const stable=equal(accounts,recheck)&&equal(closed1,closed2)&&sameMarkers;
 const counts={accounts:accounts.size,disabled:0,closed:0,preCutoffEligible:0,postCutoff:0,emailUnconfirmed:0,validMarkers:0,missingMarkers:0,invalidMarkers:0,unexpectedMarkers:0};
 const eligible=new Set();
 for(const [uid,row] of accounts){
  // Closure and disabled accounts must never be re-enabled by a marker.
  if(closed1.has(uid)){counts.closed++;continue;}
  if(row.disabled){counts.disabled++;continue;}
  if(Number(row.createdAt)>=plan.newAccountAt){counts.postCutoff++;continue;}
  const candidate=prepareGraceMarker(plan,uid,row,now);
  if(!candidate)throw Error('Cannot derive marker');
  eligible.add(uid);counts.preCutoffEligible++;
  if(!row.emailVerified)counts.emailUnconfirmed++;
  if(!existing.has(uid)){counts.missingMarkers++;continue;}
  const marker=existing.get(uid);
  if(validTransitionGrace(plan,uid,marker,now)&&marker.accountCreatedAt===candidate.accountCreatedAt)counts.validMarkers++;
  else counts.invalidMarkers++;
 }
 for(const uid of existing.keys())if(!eligible.has(uid))counts.unexpectedMarkers++;
 const complete=stable&&counts.missingMarkers===0&&counts.invalidMarkers===0&&counts.unexpectedMarkers===0;
 return {previewOnly:true,stable,cutoffReached:now>=plan.newAccountAt,...counts,coverageComplete:complete,
  // A stable snapshot never proves future coverage and cannot authorize a switch.
  canEstablishCurrentCoverage:complete&&now>=plan.newAccountAt,activationAuthorized:false};
}

export async function collectPages(readPage,{maxPages=100,maxItems=100000}={}){
 const all=[],seen=new Set();let token='';
 for(let i=0;i<maxPages;i++){
  const page=await readPage(token);
  if(!Array.isArray(page?.items)||page.items.length+all.length>maxItems)throw Error('Invalid or excessive page');
  all.push(...page.items);
  const next=page.nextPageToken??'';
  if(typeof next!=='string'||next.length>8192||seen.has(next))throw Error('Invalid pagination');
  if(!next)return all;
  seen.add(next);token=next;
 }
 throw Error('Pagination limit reached');
}
