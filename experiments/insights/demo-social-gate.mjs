// Demo-only bridge to the official social rules probe. Never imported by production.
import {createSocialAccessVerifier} from '../../functions/age-access-policy.mjs';
import {DEMO_PROJECT} from './demo-store.mjs';
const FIXTURE=/^fixture-[0-9]{1,6}$/;
const LOOP=/^127\.0\.0\.1:\d{1,5}$/;
function exact(value,keys){
 return value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
}
export function createDemoSocialGate({projectId,emulatorHost,verifyIdentity,verifyAppCheck,fetchImpl=fetch}){
 if(projectId!==DEMO_PROJECT||!LOOP.test(emulatorHost??'')||typeof verifyIdentity!=='function'||typeof verifyAppCheck!=='function')throw Error('Demo only');
 return async credentials=>{
  if(!exact(credentials,['idToken','appCheckToken'])||typeof credentials.idToken!=='string'||!credentials.idToken||typeof credentials.appCheckToken!=='string'||!credentials.appCheckToken)return null;
  try{
   if(await verifyAppCheck(credentials.appCheckToken)!==true)return null;
   const verify=createSocialAccessVerifier({
    verify:async token=>{
     const claims=await verifyIdentity(token);
     return claims?.active===true&&claims?.emailVerified===true&&typeof claims.uid==='string'&&FIXTURE.test(claims.uid)?{uid:claims.uid}:null;
    },
    // Always ask the official rules, even if the age rollout is off.
    enabled:()=>true,
    probe:async(uid,token)=>{
     const url='http://'+emulatorHost+'/v1/projects/'+projectId+'/databases/(default)/documents/artifacts/hubbyhub-98c71/ageAccessCheck/'+uid;
     const response=await fetchImpl(url,{headers:{authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(5000)});
     // A bare 404 is insufficient: require the Firestore error contract.
     if(response.status===404){
      const payload=await response.json();
      return {status:payload?.error?.status==='NOT_FOUND'?404:403};
     }
     return {status:response.status};
    }
   });
   const user=await verify(credentials.idToken);
   return user?.uid?{uid:user.uid}:null;
  }catch{return null;}
 };
}
// Administrative reporting requires official social admission AND separate demo role.
// No publication endpoint; the synthetic publisher remains a trusted test operator.
export function createDemoGatedReportReader({gate,disclosure}){
 if(typeof gate!=='function'||typeof disclosure?.read!=='function')throw Error('Invalid ports');
 return async(credentials,body)=>{
  if(!exact(body,['periodEnd'])||typeof body.periodEnd!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(body.periodEnd))return {status:400};
  try{
   const user=await gate(credentials);
   if(!user)return {status:403};
   const report=await disclosure.read(user.uid,body.periodEnd);
   if(!report)return {status:404};
   // Check official policy again before returning, reducing but not eliminating TOCTOU.
   const confirmed=await gate(credentials);
   return confirmed?.uid===user.uid?{status:200,report}:{status:403};
  }catch{return {status:503};}
 };
}
