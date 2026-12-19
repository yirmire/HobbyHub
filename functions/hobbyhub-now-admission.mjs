// Strict adult-only, closed-pilot admission. No age rollout or grace bypass.
import {validMirroredGrant} from './age-access-policy.mjs';
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);
export function createNowAdultAdmission({accessDb,projectId,allowed,accountFor,clock=Date.now}){
 if(!validId(projectId)||typeof allowed!=='function'||typeof accountFor!=='function')throw Error('Invalid Now admission ports');
 return async uid=>{
  if(!validId(uid))return false;
  try{
   if(allowed(uid)!==true)return false;
   const root='artifacts/'+projectId+'/';
   const [grant,closed,protectedAge]=await accessDb.getAll(...['ageAccessGrants/','closedAccounts/','adolescentProtection/'].map(path=>accessDb.doc(root+path+uid)));
   if(closed.exists||protectedAge.exists||!validMirroredGrant(grant.data(),clock()))return false;
   const account=await accountFor(uid);
   return account?.uid===uid&&account.emailVerified===true&&account.disabled===false&&allowed(uid)===true&&validMirroredGrant(grant.data(),clock());
  }catch{return false;}
 };
}
// Revalidate stored notices using the same mutual-consent status path.
export async function validateNowNotice({uid,entry,serviceFor,clock=Date.now}){
 if(!validId(uid)||!validId(entry?.actorId)||entry.actorId===uid||!validId(entry.groupId)||typeof entry.matchId!=='string'||!/^[a-f0-9]{64}$/.test(entry.matchId)||!Number.isSafeInteger(entry.createdAt)||!Number.isSafeInteger(entry.expiresAt)||entry.createdAt>clock()||entry.expiresAt<=clock())return null;
 try{
  const service=serviceFor(entry.groupId);
  if(!service)return null;
  const status=await service.respond(uid,entry.matchId,'status');
  if(status?.state!=='mutual'||status.peer!==entry.actorId||entry.expiresAt<=clock())return null;
  return {matchId:entry.matchId,groupId:entry.groupId,actorId:entry.actorId,createdAt:entry.createdAt,expiresAt:entry.expiresAt};
 }catch{return null;}
}
