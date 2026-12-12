import {validMirroredGrant} from '../functions/age-access-policy.mjs';
import {validAdultInvitation} from '../functions/age-invitations.mjs';

export const socialFunctions=Object.freeze(['hobbyHubNow','privateAudio','privateGallery','pushNowMutual','pushDirectMessage','pushPublication','pushGlobalMessage','pushCommunityMessage','pushGroupEvent','pushGroupEventChange']);
export const liveFunctions=Object.freeze(['hobbyHubAgeLive','syncAgeAccessGrant']);
const uidOK=uid=>typeof uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(uid);
const sameGrant=(a,b)=>['issuer','ageBand','checkedAt','validUntil'].every(key=>a?.[key]===b?.[key]);
const exactMembers=(actual,expected)=>Array.isArray(actual)&&actual.every(uidOK)&&actual.length===expected.length&&new Set(actual).size===actual.length&&expected.every(uid=>actual.includes(uid));

// Read-only evidence review. A positive result is NOT authorization to modify
// production: explicit participant agreement and an operator review remain required.
export function assessAgePilot({config,participants,functions,now=Date.now()}){
  if(!Array.isArray(participants)||participants.length<1||participants.length>25||
    !participants.every(p=>uidOK(p?.uid))||new Set(participants.map(p=>p.uid)).size!==participants.length||
    !Number.isSafeInteger(now))throw Error('Invalid assessment input');
  const expected=participants.map(p=>p.uid);
  const current=config?.pilotUids;
  const configValid=config?.mode==='pilot'&&Array.isArray(current)&&current.length>0&&
    current.every(uid=>uidOK(uid)&&expected.includes(uid))&&new Set(current).size===current.length;
  const results=participants.map((p,index)=>{
    const enrolled=configValid&&current.includes(p.uid);
    const live=Boolean(p.live?.environment==='live'&&p.live.uid===p.uid&&p.live.state==='verified_adult_live'&&
      p.live.referenceKind==='session'&&validMirroredGrant(p.live.grant,now));
    const synchronized=live&&validMirroredGrant(p.mirror,now)&&sameGrant(p.mirror,p.live.grant);
    const invitation=enrolled||validAdultInvitation(p.invitation,now);
    const eligible=p.emailVerified===true&&p.enabled===true&&p.closed===false&&invitation&&live&&synchronized;
    return {participant:index+1,enrolled,invitation,live,synchronized,eligible};
  });
  const status=name=>functions?.[name];
  const socialAligned=socialFunctions.every(name=>{
    const f=status(name);
    return f?.active===true&&f.ageChecks===true&&exactMembers(f.members,expected);
  });
  const liveAligned=liveFunctions.every(name=>{
    const f=status(name);
    return f?.active===true&&exactMembers(f.members,expected);
  });
  return {mode:config?.mode==='pilot'?'pilot':'unexpected',configValid,participants:results,
    socialAligned,liveAligned,readyForOperatorReview:configValid&&results.every(r=>r.eligible)&&socialAligned&&liveAligned};
}
