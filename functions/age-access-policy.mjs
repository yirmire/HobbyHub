import {validLiveAdultGrant} from './kai-age-live.mjs';
import {validLiveEnrollmentPlan} from './age-enrollment-live.mjs';

// Mirrors the Firestore rules contract; no client-provided grant is accepted.
export function ageAccessRequiredByConfig(config,uid){
  if(!config)return false;
  const mode=config.mode;
  if(mode==='off')return false;
  if(mode==='all')return true;
  if(mode==='pilot'){
    const pilots=Object.hasOwn(config,'pilotUids')?config.pilotUids:[];
    return !Array.isArray(pilots)||pilots.includes(uid);
  }
  return true; // malformed administrator config fails closed
}
export function validMirroredGrant(grant,now=Date.now()){
  return Boolean(grant&&Object.keys(grant).sort().join(',')==='ageBand,checkedAt,issuer,validUntil'&&validLiveAdultGrant(grant,now));
}

// The transition plan is separately mirrored to the social database by an
// operator. Missing/malformed plans fail closed if the transition is enabled.
// During the grace window, only a server-owned, plan-bound pre-cutoff marker
// postpones the requirement. Absence never exempts a new or unknown account.
export function validTransitionGrace(config,uid,grace,now=Date.now()){
  return Boolean(validLiveEnrollmentPlan(config)&&config.mode==='scheduled'&&
    typeof uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(uid)&&
    grace&&Object.keys(grace).sort().join(',')==='accountCreatedAt,issuer,planId,uid,validUntil'&&
    grace.issuer==='firebase-auth'&&grace.uid===uid&&grace.planId===config.planId&&
    Number.isSafeInteger(grace.accountCreatedAt)&&grace.accountCreatedAt>=0&&grace.accountCreatedAt<config.newAccountAt&&
    grace.validUntil===config.existingDeadline&&Number.isSafeInteger(now)&&now<grace.validUntil);
}
export function transitionAgeRequired(config,uid,grace,now=Date.now()){
  if(!validLiveEnrollmentPlan(config)||!Number.isSafeInteger(now))return true;
  if(config.mode==='off'||now<config.newAccountAt)return false;
  return now>=config.existingDeadline||!validTransitionGrace(config,uid,grace,now);
}

// A future controlled deployment of the HTTPS services must check the same
// Firebase rules via the member's ID token before accessing admin-only data.
export function createSocialAccessVerifier({verify,enabled,probe}){
  return async token=>{
    const user=await verify(token);
    if(!user||!enabled(user))return user;
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(user.uid||''))return null;
    try{
      const response=await probe(user.uid,token);
      // The check path intentionally need not contain a document. Firestore
      // evaluates its get rule before returning 404 for an allowed absent doc.
      return response.status===200||response.status===404?user:null;
    }catch{return null;}
  };
}

// Push functions use Admin SDK and bypass client rules. Filter actors and
// recipients with the same server-owned configuration and grant contract.
export async function loadPushAgeAccess(db,project,enabled,pilotMembers=null,{transitionEnabled=false,now=()=>Date.now()}={}){
  if(!enabled&&!transitionEnabled)return async()=>true;
  const document=path=>db.doc('artifacts/'+project+'/'+path);
  let configPromise,transitionPromise;
  const cache=new Map();
  return async uid=>{
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid||''))return false;
    // This release only probes the enrolled pilot, never other members.
    if(!transitionEnabled&&pilotMembers&&!pilotMembers.has(uid))return true;
    if(!configPromise)configPromise=document('ageAccessConfig/rollout').get().then(s=>s.data()||null);
    const config=await configPromise.catch(()=>undefined);
    if(config===undefined)return false;
    const pilotRequired=ageAccessRequiredByConfig(config,uid);
    if(!transitionEnabled&&!pilotRequired)return true;
    if(transitionEnabled&&!transitionPromise)transitionPromise=document('ageTransitionConfig/rollout').get().then(s=>s.data()||null);
    const transition=transitionEnabled?await transitionPromise.catch(()=>undefined):null;
    if(transitionEnabled&&transition===undefined)return false;
    if(!cache.has(uid))cache.set(uid,(async()=>{
      let required=pilotRequired;
      if(transitionEnabled&&!required){
        const at=now();
        // Only read a grace marker in the relevant adaptation window.
        const inGrace=validLiveEnrollmentPlan(transition)&&transition.mode==='scheduled'&&at>=transition.newAccountAt&&at<transition.existingDeadline;
        const grace=inGrace?(await document('ageTransitionGrace/'+uid).get()).data():null;
        required=transitionAgeRequired(transition,uid,grace,at);
      }
      if(!required&&transitionEnabled){
        const closed=await document('closedAccounts/'+uid).get();
        return !closed.exists;
      }
      const [grant,closed]=await db.getAll(document('ageAccessGrants/'+uid),document('closedAccounts/'+uid));
      return !closed.exists&&validMirroredGrant(grant.data(),now());
    })());
    return cache.get(uid).catch(()=>false);
  };
}
