import {validLiveAdultGrant} from './kai-age-live.mjs';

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
export async function loadPushAgeAccess(db,project,enabled,pilotMembers=null){
  if(!enabled)return async()=>true;
  const root=db.collection('artifacts').doc(project);
  let configPromise;
  const cache=new Map();
  return async uid=>{
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid||''))return false;
    // This release only probes the enrolled pilot, never other members.
    if(pilotMembers&&!pilotMembers.has(uid))return true;
    if(!configPromise)configPromise=root.doc('ageAccessConfig/rollout').get().then(s=>s.data()||null);
    const config=await configPromise.catch(()=>undefined);
    if(config===undefined)return false;
    if(!ageAccessRequiredByConfig(config,uid))return true;
    if(!cache.has(uid))cache.set(uid,(async()=>{
      const [grant,closed]=await db.getAll(root.doc('ageAccessGrants/'+uid),root.doc('closedAccounts/'+uid));
      return !closed.exists&&validMirroredGrant(grant.data());
    })());
    return cache.get(uid).catch(()=>false);
  };
}
