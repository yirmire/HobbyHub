import test from 'node:test';
import assert from 'node:assert/strict';
import {createFamilyTestService,simulatedMinorCapabilities} from '../functions/family-protection-test.mjs';
const date=Date.UTC(2026,11,12,12);
function fixture(){
  let time=date,legal=false;
  const links=new Map(),invites=new Map();
  const store={environment:'family-test',readInvitation:async key=>invites.get(key),
    transaction:async fn=>fn({readLink:async uid=>links.get(uid),readInvitation:async key=>invites.get(key),
      writeLink:(uid,data)=>links.set(uid,data),writeInvitation:(key,data)=>invites.set(key,data)})};
  const readAgeProof=async uid=>({environment:'family-test',uid,verified:true,band:uid==='child'?'under16':'18+',validUntil:date+86400000});
  const verifyLegalRelationship=async({childUid,guardianUid})=>({environment:'family-test',verified:legal,kind:'legal-guardian',childUid,guardianUid,validUntil:date+86400000});
  const service=createFamilyTestService({store,readAgeProof,verifyLegalRelationship,now:()=>time});
  return {service,links,invites,readAgeProof,setLegal:()=>{legal=true;},advance:ms=>{time+=ms;}};
}
test('family simulation requires independent legal-guardian evidence and single-use invitations',async()=>{
  const f=fixture();
  assert.deepEqual(await f.service.start('adult'),{state:'denied'});
  const invite=await f.service.start('child');
  assert.equal(invite.state,'pending');
  assert.doesNotMatch(JSON.stringify([...f.links.values(),...f.invites.values()]),new RegExp(invite.token));
  assert.deepEqual(await f.service.approve('child',invite.token,'fixture'),{state:'denied'});
  assert.deepEqual(await f.service.approve('adult',invite.token,'fixture'),{state:'denied'});
  f.setLegal();
  assert.deepEqual(await f.service.approve('adult',invite.token,'fixture'),{state:'active'});
  assert.deepEqual(await f.service.approve('other',invite.token,'fixture'),{state:'denied'});
  assert.deepEqual(await f.service.start('child'),{state:'denied'});
  assert.doesNotMatch(JSON.stringify([...f.links.values()]),/fixture/);
});
test('expired invitations and production proof cannot create a family link',async()=>{
  const f=fixture();const invite=await f.service.start('child');f.setLegal();f.advance(31*60000);
  assert.deepEqual(await f.service.approve('adult',invite.token,'fixture'),{state:'denied'});
  assert.throws(()=>createFamilyTestService({store:{environment:'live'},readAgeProof:async()=>({}),verifyLegalRelationship:async()=>({})}));
});
test('only the linked guardian can change controls; suspension denies every social capability',async()=>{
  const f=fixture();f.setLegal();const invite=await f.service.start('child');await f.service.approve('adult',invite.token,'fixture');
  const controls={communityRead:true,approvedContactChat:true,dailyMinutes:45};
  assert.deepEqual(await f.service.changeControls('child','child',controls),{state:'denied'});
  assert.deepEqual(await f.service.changeControls('other','child',controls),{state:'denied'});
  assert.deepEqual(await f.service.changeControls('adult','child',{...controls,publicChat:true}),{state:'denied'});
  assert.deepEqual(await f.service.changeControls('adult','child',controls),{state:'active'});
  const age=await f.readAgeProof('child');
  const guardianProof=await f.readAgeProof('adult');
  const relationshipProof={environment:'family-test',verified:true,kind:'legal-guardian',childUid:'child',guardianUid:'adult',validUntil:date+86400000};
  const permission=[{name:'join-groups',enabled:true},{name:'text-chat-private',enabled:true}];
  const caps=()=>simulatedMinorCapabilities({link:f.links.get('child'),ageProof:age,guardianProof,relationshipProof,providerPermissions:permission,approvedContact:true,now:date});
  assert.equal(caps().communityRead,true);assert.equal(caps().approvedContactChat,true);
  for(const key of ['publicDiscovery','preciseLocation','publicChat','photoVideoSharing','voiceMessages','randomChat','now','inPersonEvents'])assert.equal(caps()[key],false);
  assert.deepEqual(await f.service.suspend('other','child','revoke'),{state:'denied'});
  assert.deepEqual(await f.service.suspend('child','child','review'),{state:'in_review'});
  assert.equal(caps().access,'support-only');assert.equal(caps().communityRead,false);
  assert.equal(caps().approvedContactChat,false);
  assert.deepEqual(await f.service.changeControls('adult','child',controls),{state:'denied'});
  assert.deepEqual(await f.service.suspend('adult','child','revoke'),{state:'revoked'});
  assert.equal(caps().support,true);
});

test('each simulated access decision requires current adult and legal relationship evidence',async()=>{
  const f=fixture();f.setLegal();const invite=await f.service.start('child');
  await f.service.approve('adult',invite.token,'fixture');
  await f.service.changeControls('adult','child',{communityRead:true,approvedContactChat:true,dailyMinutes:45});
  const guardianProof=await f.readAgeProof('adult');
  const relationshipProof={environment:'family-test',verified:true,kind:'legal-guardian',childUid:'child',guardianUid:'adult',validUntil:date+86400000};
  const evidence={link:f.links.get('child'),ageProof:await f.readAgeProof('child'),guardianProof,relationshipProof,
    providerPermissions:[{name:'join-groups',enabled:true},{name:'text-chat-private',enabled:true}],approvedContact:true,now:date};
  assert.equal(simulatedMinorCapabilities(evidence).approvedContactChat,true);
  for(const missingOrInvalid of [
    {guardianProof:null},{guardianProof:{...guardianProof,uid:'other'}},
    {guardianProof:{...guardianProof,band:'16-17'}},{guardianProof:{...guardianProof,validUntil:date}},
    {relationshipProof:null},{relationshipProof:{...relationshipProof,verified:false}},
    {relationshipProof:{...relationshipProof,guardianUid:'other'}},{relationshipProof:{...relationshipProof,childUid:'other'}},
    {relationshipProof:{...relationshipProof,validUntil:date}},{relationshipProof:{...relationshipProof,environment:'live'}}
  ]){
    const c=simulatedMinorCapabilities({...evidence,...missingOrInvalid});
    assert.equal(c.access,'support-only');
    assert.equal(c.communityRead,false);assert.equal(c.approvedContactChat,false);assert.equal(c.support,true);
  }
});
