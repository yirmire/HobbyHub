// Simulated family-link workflow only. Not an exported HTTP function, not
// a real guardianship verifier, and never a source of production access.
import {randomBytes,createHash} from 'node:crypto';
const environment='family-test';
const uidPattern=/^[A-Za-z0-9_-]{1,128}$/;
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const minorBands=new Set(['under16','16-17']);
const invitationLifetime=30*60*1000;
const hash=token=>createHash('sha256').update(token).digest('hex');
const uidOK=uid=>typeof uid==='string'&&uidPattern.test(uid);
const fresh=(proof,at)=>proof?.environment===environment&&proof.verified===true&&
  Number.isSafeInteger(proof.validUntil)&&proof.validUntil>at;
const defaults=()=>({communityRead:false,approvedContactChat:false,dailyMinutes:60});
const validControls=value=>Boolean(value&&Object.keys(value).sort().join(',')==='approvedContactChat,communityRead,dailyMinutes'&&
  typeof value.communityRead==='boolean'&&typeof value.approvedContactChat==='boolean'&&
  Number.isInteger(value.dailyMinutes)&&value.dailyMinutes>=15&&value.dailyMinutes<=120);

export function createFamilyTestService({store,readAgeProof,verifyLegalRelationship,now=()=>Date.now(),newToken=()=>randomBytes(32).toString('base64url')}){
  if(store?.environment!==environment||typeof readAgeProof!=='function'||typeof verifyLegalRelationship!=='function')throw Error('Family simulation only');
  return {
    async start(childUid){
      if(!uidOK(childUid))return {state:'denied'};
      const age=await readAgeProof(childUid);
      const at=now();
      if(!fresh(age,at)||age.uid!==childUid||!minorBands.has(age.band))return {state:'denied'};
      const token=newToken();
      if(!tokenPattern.test(token))throw Error('Invalid invitation generator');
      const key=hash(token),expiresAt=at+invitationLifetime;
      const result=await store.transaction(async tx=>{
        const current=await tx.readLink(childUid);
        const collision=await tx.readInvitation(key);
        if(collision||current?.state==='active'||current?.state==='in_review'||
           (current?.state==='pending'&&current.expiresAt>at))return false;
        tx.writeLink(childUid,{environment,childUid,ageBand:age.band,state:'pending',invitationHash:key,expiresAt,updatedAt:at});
        tx.writeInvitation(key,{environment,childUid,state:'pending',expiresAt});
        return true;
      });
      return result?{state:'pending',token,expiresAt}:{state:'denied'};
    },
    async approve(guardianUid,token,opaqueRelationshipProof){
      if(!uidOK(guardianUid)||typeof token!=='string'||!tokenPattern.test(token)||typeof opaqueRelationshipProof!=='string'||!opaqueRelationshipProof.trim()||opaqueRelationshipProof.length>4096)return {state:'denied'};
      const key=hash(token),invitation=await store.readInvitation(key);
      if(invitation?.environment!==environment||invitation.state!=='pending'||!uidOK(invitation.childUid)||invitation.childUid===guardianUid||invitation.expiresAt<=now())return {state:'denied'};
      const childUid=invitation.childUid;
      const [child,guardian,relationship]=await Promise.all([
        readAgeProof(childUid),readAgeProof(guardianUid),verifyLegalRelationship({childUid,guardianUid,opaqueProof:opaqueRelationshipProof})
      ]);
      const at=now();
      // Being an adult is NOT proof of legal responsibility.
      if(!fresh(child,at)||child.uid!==childUid||!minorBands.has(child.band)||!fresh(guardian,at)||guardian.uid!==guardianUid||guardian.band!=='18+'||
        !fresh(relationship,at)||relationship.childUid!==childUid||relationship.guardianUid!==guardianUid||
        relationship.kind!=='legal-guardian')return {state:'denied'};
      return store.transaction(async tx=>{
        const current=await tx.readLink(childUid);
        const latest=await tx.readInvitation(key);
        if(current?.environment!==environment||current.state!=='pending'||current.invitationHash!==key||
           current.ageBand!==child.band||latest?.environment!==environment||latest.state!=='pending'||
           latest.childUid!==childUid||latest.expiresAt<=now()||current.expiresAt<=now()||
           !fresh(child,now())||!fresh(guardian,now())||!fresh(relationship,now()))return {state:'denied'};
        tx.writeLink(childUid,{environment,childUid,guardianUid,ageBand:child.band,state:'active',
          verifiedAt:at,validUntil:Math.min(child.validUntil,guardian.validUntil,relationship.validUntil),controls:defaults(),updatedAt:at});
        tx.writeInvitation(key,{environment,childUid,state:'used',expiresAt:latest.expiresAt});
        return {state:'active'};
      });
    },
    async changeControls(guardianUid,childUid,controls){
      if(!uidOK(guardianUid)||!uidOK(childUid)||!validControls(controls))return {state:'denied'};
      return store.transaction(async tx=>{
        const link=await tx.readLink(childUid);
        if(link?.environment!==environment||link.state!=='active'||link.guardianUid!==guardianUid||link.validUntil<=now())return {state:'denied'};
        tx.writeLink(childUid,{...link,controls:{...controls},updatedAt:now()});
        return {state:'active'};
      });
    },
    async suspend(actorUid,childUid,action){
      if(!uidOK(actorUid)||!uidOK(childUid)||!['revoke','review'].includes(action))return {state:'denied'};
      return store.transaction(async tx=>{
        const link=await tx.readLink(childUid);
        if(link?.environment!==environment||!['active','pending','in_review'].includes(link.state)||
           (actorUid!==childUid&&actorUid!==link.guardianUid))return {state:'denied'};
        const invitation=link.invitationHash?await tx.readInvitation(link.invitationHash):null;
        const state=action==='review'?'in_review':'revoked';
        tx.writeLink(childUid,{...link,state,updatedAt:now()});
        if(invitation)tx.writeInvitation(link.invitationHash,{...invitation,state:'revoked'});
        return {state};
      });
    }
  };
}

// Conservative hypothetical capabilities. Each actual protected operation
// would also require server-side authorization and a verified age signal,
// a current legal link, provider permissions and per-contact restrictions.
export function simulatedMinorCapabilities({link,ageProof,guardianProof,relationshipProof,providerPermissions=[],approvedContact=false,now=Date.now()}){
  const active=Boolean(link?.environment===environment&&link.state==='active'&&link.validUntil>now&&
    fresh(ageProof,now)&&ageProof.uid===link.childUid&&minorBands.has(ageProof.band)&&ageProof.band===link.ageBand&&validControls(link.controls)&&
    uidOK(link.guardianUid)&&link.guardianUid!==link.childUid&&
    fresh(guardianProof,now)&&guardianProof.uid===link.guardianUid&&guardianProof.band==='18+'&&
    fresh(relationshipProof,now)&&relationshipProof.kind==='legal-guardian'&&
    relationshipProof.childUid===link.childUid&&relationshipProof.guardianUid===link.guardianUid);
  const allowed=name=>Array.isArray(providerPermissions)&&providerPermissions.some(p=>p?.name===name&&p.enabled===true);
  return {
    environment,access:active?'restricted-preview':'support-only',
    privateProfile:true,publicDiscovery:false,preciseLocation:false,publicChat:false,
    photoVideoSharing:false,voiceMessages:false,randomChat:false,now:false,inPersonEvents:false,
    communityRead:active&&link.controls.communityRead&&allowed('join-groups'),
    approvedContactChat:active&&link.controls.approvedContactChat&&approvedContact===true&&allowed('text-chat-private'),
    dailyMinutes:active?link.controls.dailyMinutes:null,support:true,review:true
  };
}
