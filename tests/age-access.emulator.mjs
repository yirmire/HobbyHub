import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';

// This script refuses to run against any real project or remote service.
const {FIRESTORE_EMULATOR_HOST:store,FIREBASE_AUTH_EMULATOR_HOST:auth,GCLOUD_PROJECT:demo}=process.env;
assert.match(store||'',/^127\.0\.0\.1:\d+$/);
assert.match(auth||'',/^127\.0\.0\.1:\d+$/);
assert.match(demo||'',/^demo-/);
const base='http://'+store+'/v1/projects/'+demo+'/databases/(default)/documents';
const root='/artifacts/hubbyhub-98c71';
const authUrl='http://'+auth+'/identitytoolkit.googleapis.com/v1';
const config=root+'/ageAccessConfig/rollout';
const transitionConfig=root+'/ageTransitionConfig/rollout';
const gracePath=uid=>root+'/ageTransitionGrace/'+uid;
const grantPath=uid=>root+'/ageAccessGrants/'+uid;
const str=stringValue=>({stringValue});
const int=value=>({integerValue:String(value)});
const list=values=>({arrayValue:{values:values.map(str)}});
const json=(method,token,body)=>({method,headers:{'Content-Type':'application/json',connection:'close',...(token?{authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
async function account(verified=true){
  const payload={email:randomUUID()+'@example.test',password:randomUUID(),returnSecureToken:true};
  const response=await fetch(authUrl+'/accounts:signUp?key=demo',json('POST',null,payload));
  assert.equal(response.status,200);
  const created=await response.json();
  if(!verified)return created;
  const update=await fetch(authUrl+'/projects/'+demo+'/accounts:update',json('POST','owner',{localId:created.localId,emailVerified:true}));
  assert.equal(update.status,200);
  const signedIn=await fetch(authUrl+'/accounts:signInWithPassword?key=demo',json('POST',null,payload));
  assert.equal(signedIn.status,200);
  return signedIn.json();
}
async function request(token,method,path,expected,fields){
  const response=await fetch(base+path,json(method,token,fields?{fields}:undefined));
  assert.equal(response.status,expected,method+' '+path.split('/').slice(0,-1).join('/')+': '+(await response.text()));
}
async function seed(path,fields){return request('owner','PATCH',path,200,fields);}
const adult=await account(),unknown=await account(),unverified=await account(false),regular=await account();
const id=adult.localId,other=unknown.localId;
const feed=root+'/public/data/posts/sample';
const group=root+'/public/data/groups/sample';
const event=root+'/public/data/events/sample';
const profile=root+'/public/data/members/'+id;
const thread=root+'/dm_threads/'+[id,other].sort().join('_');
const device=root+'/mobilePushDevices/'+'a'.repeat(64);
await seed(feed,{userId:str(id)});
await seed(group,{members:list([id,other]),createdBy:str(id)});
await seed(event,{createdBy:str(id)});
await seed(profile,{uid:str(id)});
await seed(thread,{participants:list([id,other].sort())});
await seed(device,{uid:str(other),token:str('fixture-notification-token')});
const surfaces=[feed,group,event,profile,thread];
const assertReads=async(token,code)=>{for(const path of surfaces)await request(token,'GET',path,code);};
const grant=(issuer='kai-live',time=Date.now()-3000)=>({issuer:str(issuer),ageBand:str('18+'),checkedAt:int(time),validUntil:int(time+86400000)});
const source=readFileSync(new URL('../firestore.rules',import.meta.url),'utf8');
assert.match(source,/return (true|false); \/\/ AGE_ACCESS_SWITCH/);
assert.match(source,/return false; \/\/ AGE_TRANSITION_SWITCH/);
const off=source.replace(/return (true|false); \/\/ AGE_ACCESS_SWITCH/,'return false; // AGE_ACCESS_SWITCH');
const enabled=source.replace(/return (true|false); \/\/ AGE_ACCESS_SWITCH/,'return true; // AGE_ACCESS_SWITCH');
const transitionOn=enabled.replace(/return false; \/\/ AGE_TRANSITION_SWITCH/,'return true; // AGE_TRANSITION_SWITCH');
async function loadRules(rules){
  const res=await fetch('http://'+store+'/emulator/v1/projects/'+demo+':securityRules',{
    method:'PUT',body:JSON.stringify({rules:{files:[{content:rules}]}})
  });
  assert.ok(res.ok,await res.text());
}
try{
  await loadRules(off);
  // Published breaker is off even if a config is mistakenly set to all.
  await seed(config,{mode:str('all'),pilotUids:list([])});
  await assertReads(adult.idToken,200);
  await assertReads(unknown.idToken,200);
  await request(null,'GET',feed,403);
  await loadRules(enabled);
  // Pilot applies only to the listed UID.
  await seed(config,{mode:str('pilot'),pilotUids:list([id])});
  await assertReads(adult.idToken,403);
  await assertReads(unknown.idToken,200);
  await request(adult.idToken,'GET',root+'/ageAccessCheck/'+id,403);
  await request(adult.idToken,'GET',root+'/ageAccessEnrollment/'+id,404);
  await request(unknown.idToken,'GET',root+'/ageAccessEnrollment/'+other,403);
  await request(unknown.idToken,'GET',root+'/ageAccessEnrollment/'+id,403);
  await request(unknown.idToken,'GET',root+'/ageAccessCheck/'+other,404);
  // Browser cannot set a grant or alter the rollout, even for itself.
  await request(adult.idToken,'PATCH',grantPath(id),403,grant());
  await request(adult.idToken,'PATCH',config,403,{mode:str('off')});
  await seed(grantPath(id),grant('kai-test'));
  await assertReads(adult.idToken,403);
  await seed(grantPath(id),grant('kai-live',Date.now()-2*86400000));
  await assertReads(adult.idToken,403);
  await seed(grantPath(id),grant('kai-live',Date.now()+60000));
  await assertReads(adult.idToken,403);
  await seed(grantPath(id),{...grant(),forged:str('extra')});
  await assertReads(adult.idToken,403);
  await seed(grantPath(id),grant());
  await assertReads(adult.idToken,200);
  await request(adult.idToken,'GET',grantPath(id),403);
  await request(adult.idToken,'PATCH',grantPath(id),403,grant());
  await request(adult.idToken,'DELETE',grantPath(id),403);
  await request(adult.idToken,'GET',root+'/ageAccessCheck/'+id,404);
  await request(unknown.idToken,'GET',root+'/ageAccessCheck/'+id,403);
  // Expanding the private pilot requires a proof for each enrolled account,
  // without restricting the rest of the network.
  await seed(config,{mode:str('pilot'),pilotUids:list([id,other])});
  await assertReads(adult.idToken,200);
  await assertReads(unknown.idToken,403);
  await request(regular.idToken,'GET',feed,200);
  await request(regular.idToken,'GET',root+'/ageAccessEnrollment/'+regular.localId,403);
  await request(unknown.idToken,'GET',root+'/ageAccessEnrollment/'+other,404);
  await seed(grantPath(other),grant());
  await assertReads(unknown.idToken,200);
  await request(unknown.idToken,'GET',root+'/ageAccessCheck/'+other,404);
  await seed(grantPath(other),{state:str('revoked')});
  await assertReads(unknown.idToken,403);
  await assertReads(adult.idToken,200);
  await request(regular.idToken,'GET',feed,200);
  // A separate, disabled-by-default transition cannot affect current access.
  const day=86400000,at=Date.now();
  const plan=(cutoff,deadline)=>({environment:str('transition-enrollment-live'),mode:str('scheduled'),planId:str('fixture'),
    noticeAt:int(at-3*day),newAccountAt:int(cutoff),existingDeadline:int(deadline)});
  const grace=(uid,cutoff,deadline)=>({issuer:str('firebase-auth'),uid:str(uid),planId:str('fixture'),accountCreatedAt:int(cutoff-1),validUntil:int(deadline)});
  await seed(config,{mode:str('pilot'),pilotUids:list([id])});
  const cutoff=at-day,deadline=at+day;
  await seed(transitionConfig,plan(cutoff,deadline));
  await assertReads(unknown.idToken,200); // switch still false
  await request(unknown.idToken,'PATCH',transitionConfig,403,{mode:str('off')});
  await request(unknown.idToken,'PATCH',gracePath(other),403,grace(other,cutoff,deadline));
  await request(unknown.idToken,'GET',transitionConfig,403);
  await loadRules(transitionOn);
  await assertReads(adult.idToken,200);
  await assertReads(unknown.idToken,403); // no marker cannot bypass cutoff
  await request(regular.idToken,'GET',feed,403);
  await request(unknown.idToken,'GET',root+'/ageAccessEnrollment/'+other,404);
  await seed(gracePath(other),grace(other,cutoff,deadline));
  await assertReads(unknown.idToken,200);
  await request(unknown.idToken,'GET',gracePath(other),403);
  await request(unknown.idToken,'PATCH',gracePath(other),403,{...grace(other,cutoff,deadline),validUntil:int(deadline+day)});
  await request(unknown.idToken,'GET',root+'/ageAccessEnrollment/'+other,403);
  await seed(gracePath(other),{...grace(other,cutoff,deadline),planId:str('wrong')});
  await assertReads(unknown.idToken,403);
  await seed(gracePath(other),{...grace(other,cutoff,deadline),accountCreatedAt:int(cutoff)});
  await assertReads(unknown.idToken,403);
  await seed(gracePath(other),grace(other,cutoff,deadline));
  await seed(config,{mode:str('pilot'),pilotUids:list([id,other])});
  await assertReads(unknown.idToken,403); // grace never bypasses an existing pilot
  await seed(config,{mode:str('pilot'),pilotUids:list([id])});
  await seed(transitionConfig,plan(cutoff,at-1000));
  await assertReads(unknown.idToken,403); // adaptation deadline passed
  await seed(grantPath(other),grant());
  await assertReads(unknown.idToken,200);
  await seed(grantPath(other),{state:str('revoked')});
  await seed(transitionConfig,plan(at+day,at+2*day));
  await assertReads(unknown.idToken,200); // notice before cutoff
  await seed(transitionConfig,{environment:str('transition-enrollment-live'),mode:str('off')});
  await assertReads(unknown.idToken,200);
  await seed(transitionConfig,{environment:str('transition-enrollment-test'),mode:str('off')});
  await assertReads(unknown.idToken,403); // malformed / test plan fails closed
  await loadRules(enabled);
  await assertReads(unknown.idToken,200); // compiled switch is rollback
  // General mode requires the correct live, unexpired grant and verified email.
  await seed(config,{mode:str('all'),pilotUids:list([])});
  await assertReads(adult.idToken,200);
  await assertReads(unknown.idToken,403);
  const message=uid=>({senderId:str(uid),text:str('Mensagem fictícia'),createdAt:int(Date.now())});
  await request(adult.idToken,'POST',thread+'/messages?documentId=adult-message',200,message(id));
  await request(unknown.idToken,'POST',thread+'/messages?documentId=unknown-message',403,message(other));
  await request(unknown.idToken,'GET',thread+'/messages/adult-message',403);
  await request(unknown.idToken,'PATCH',thread,403,{participants:list([id,other].sort())});
  await request(unknown.idToken,'DELETE',device,403);
  await seed(grantPath(unverified.localId),grant());
  await request(unverified.idToken,'GET',feed,403);
  // Account closure is not an age-gated social operation.
  const closure=root+'/accountClosureRequests/'+other;
  const docRoot='projects/'+demo+'/databases/(default)/documents';
  const response=await fetch(base+':commit',json('POST',unknown.idToken,{writes:[{
    update:{name:docRoot+closure,fields:{status:str('received')}},
    updateTransforms:['createdAt','updatedAt'].map(fieldPath=>({fieldPath,setToServerValue:'REQUEST_TIME'}))
  }]}));
  assert.equal(response.status,200,await response.text());
  await request(unknown.idToken,'GET',closure,200);
  await request(adult.idToken,'GET',closure,403);
  // Closing an account still overrides an otherwise valid grant.
  await seed(root+'/closedAccounts/'+id,{blockedAt:{timestampValue:new Date().toISOString()}});
  await request(adult.idToken,'GET',feed,403);
  await seed(config,{mode:str('off'),pilotUids:list([])});
  await assertReads(unknown.idToken,200);
  await request(adult.idToken,'GET',feed,403);
  console.log('Age access: off, pilot, all, stale/test/forged grants, closure and rollback verified.');
}finally{await loadRules(source);}
