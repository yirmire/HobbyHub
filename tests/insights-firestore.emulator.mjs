import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createDemoControl,createDemoOperations} from '../experiments/insights/demo-operations.mjs';
import {createDemoSocialGate,createDemoGatedReportReader} from '../experiments/insights/demo-social-gate.mjs';
import {createRequire} from 'node:module';
import {createDemoStore,createDemoInsightsService,DEMO_PROJECT} from '../experiments/insights/demo-store.mjs';
import {createDemoDisclosureStore} from '../experiments/insights/demo-disclosure.mjs';
import {purgeFixtureMember} from '../experiments/insights/demo-maintenance.mjs';

const {GCLOUD_PROJECT:project,FIRESTORE_EMULATOR_HOST:storeHost,FIREBASE_AUTH_EMULATOR_HOST:authHost}=process.env;
assert.equal(project,DEMO_PROJECT);
assert.match(storeHost??'',/^127\.0\.0\.1:\d+$/);
assert.match(authHost??'',/^127\.0\.0\.1:\d+$/);
assert.equal(process.env.GOOGLE_APPLICATION_CREDENTIALS,undefined,'No cloud credentials allowed');
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const {initializeApp,deleteApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore,FieldPath}=require('firebase-admin/firestore');
const app=initializeApp({projectId:project},'insights-emulator');
const auth=getAuth(app), db=getFirestore(app);
const firestoreBase='http://'+storeHost+'/v1/projects/'+project+'/databases/(default)/documents';
const policy=uid=>db.doc('insightsFixturePolicies/'+uid);
const daily=(uid,day)=>db.doc('insightsFixtureDaily/'+uid+'_'+day);
const day='2026-12-17', first=Date.parse(day+'T03:00:00Z'), DAY=86400000;
let now=first;
const fixturePolicy={pilot:true,socialAllowed:true,active:true,adultVerified:true,insightsAdmin:false};
const password='Local-fixture-only-2026';
async function signIn(email){
 const response=await fetch('http://'+authHost+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});
 assert.equal(response.status,200);
 return (await response.json()).idToken;
}
async function account(uid,emailVerified=true){
 const email=uid+'@example.test';
 await auth.createUser({uid,email,password,emailVerified});
 return signIn(email);
}
async function clientDenied(token,method,path,body){
 const response=await fetch(firestoreBase+'/'+path,{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
 assert.equal(response.status,403,method+' '+path);
}
try{
 const [a,b,c]=await Promise.all([account('fixture-1'),account('fixture-10'),account('fixture-2',false)]);
 const store=createDemoStore({db,projectId:project,emulatorHost:storeHost});
 const service=createDemoInsightsService({
  store,now:()=>now,
  verifyAppCheck:async token=>token==='fixture-app-check',
  verifyIdentity:async token=>{
   try{
    const decoded=await auth.verifyIdToken(token,true);
    const member=await auth.getUser(decoded.uid);
    return {uid:decoded.uid,emailVerified:decoded.email_verified===true&&member.emailVerified,active:!member.disabled};
   }catch{return null;}
  }
 });
 const cred=token=>({idToken:token,appCheckToken:'fixture-app-check'});
 await Promise.all(['fixture-1','fixture-10','fixture-2'].map(uid=>policy(uid).set(fixturePolicy)));
 assert.equal((await service.recordAccess(cred(c),{})).status,403);
 assert.equal((await service.recordAccess(cred('invalid'),{})).status,403);
 assert.equal((await service.recordAccess({...cred(a),appCheckToken:'invalid'},{})).status,403);
 assert.equal((await service.recordAccess(cred(a),{uid:'fixture-10'})).status,400);
 const repeated=await Promise.all(Array.from({length:5},()=>service.recordAccess(cred(a),{})));
 assert.ok(repeated.every(r=>r.status===204),JSON.stringify(repeated));
 const collection=db.collection('insightsFixtureDaily');
 assert.equal((await collection.get()).size,1);
 const original=(await daily('fixture-1',day).get()).data();
 assert.equal(original.day,day);
 assert.equal(original.expiresAt.toMillis(),first+30*DAY);
 now+=1000;
 assert.equal((await service.recordAccess(cred(a),{})).status,204);
 assert.equal((await daily('fixture-1',day).get()).data().expiresAt.toMillis(),original.expiresAt.toMillis());
 now=first+DAY;
 assert.equal((await service.recordAccess(cred(a),{})).status,204);
 assert.equal((await service.recordAccess(cred(b),{})).status,204);
 assert.equal((await collection.get()).size,3);
 console.log('PASS: emulator transactions, daily deduplication and clock boundary');
 const path='insightsFixtureDaily/fixture-1_2026-12-17';
 await clientDenied(a,'GET',path);
 await clientDenied(null,'GET',path);
 await clientDenied(a,'PATCH',path,{fields:{day:{stringValue:'forged'}}});
 await clientDenied(a,'DELETE',path);
 await clientDenied(a,'GET','insightsFixtureDaily');
 await clientDenied(a,'PATCH','insightsFixturePolicies/fixture-1',{fields:{insightsAdmin:{booleanValue:true}}});
 assert.equal((await service.authorizeReport(cred(a),{})).status,403);
 await policy('fixture-1').update({insightsAdmin:true});
 assert.equal((await service.authorizeReport(cred(a),{})).status,204);
 await policy('fixture-1').update({insightsAdmin:false,socialAllowed:false});
 assert.equal((await service.authorizeReport(cred(a),{})).status,403);
 assert.equal((await service.recordAccess(cred(a),{})).status,403);
 await auth.updateUser('fixture-10',{disabled:true});
 assert.equal((await service.recordAccess(cred(b),{})).status,403);
 console.log('PASS: Auth emulator, rules deny-all and revocation');
 const removal=await purgeFixtureMember({db,projectId:project,emulatorHost:storeHost,documentId:FieldPath.documentId()},'fixture-1');
 assert.equal(removal.deleted,2);
 assert.equal((await policy('fixture-1').get()).exists,false);
 assert.equal((await daily('fixture-1',day).get()).exists,false);
 assert.equal((await daily('fixture-1','2026-12-18').get()).exists,false);
 assert.equal((await daily('fixture-10','2026-12-18').get()).exists,true);
 assert.equal((await service.recordAccess(cred(a),{})).status,403);
 assert.equal((await purgeFixtureMember({db,projectId:project,emulatorHost:storeHost,documentId:FieldPath.documentId()},'fixture-1')).deleted,0);
 console.log('PASS: scoped purge and no recreation after revocation');
 // A separate disclosure role publishes one coarse immutable synthetic report.
 const reportClock=Date.parse('2026-12-14T03:00:00Z');
 const disclosure=createDemoDisclosureStore({db,projectId:project,emulatorHost:storeHost,now:()=>reportClock});
 const reportInput={source:'synthetic',periodEnd:'2026-12-13',eligible:50,members:25};
 await policy('fixture-2').update({insightsPublisher:true});
 await policy('fixture-10').update({insightsAdmin:true});
 assert.equal(await disclosure.publish('fixture-10',reportInput),false);
 const published=await Promise.all([disclosure.publish('fixture-2',reportInput),disclosure.publish('fixture-2',reportInput)]);
 assert.equal(published.filter(Boolean).length,1);
 assert.equal(await disclosure.publish('fixture-2',{...reportInput,members:35}),false);
 assert.equal(await disclosure.read('fixture-2',reportInput.periodEnd),null);
 // This lower-level store checks policy, not Auth. Reenable synthetic identity for read.
 await auth.updateUser('fixture-10',{disabled:false});
 const report=await disclosure.read('fixture-10',reportInput.periodEnd);
 assert.deepEqual(report,{version:1,source:'synthetic',periodEnd:'2026-12-13',metric:'weeklyActive',status:'available',lowerPercent:40,upperPercent:60});
 await clientDenied(a,'GET','insightsFixtureReleases/2026-12-13');
 await clientDenied(a,'PATCH','insightsFixtureReleases/2026-12-13',{fields:{status:{stringValue:'available'}}});
 await policy('fixture-10').update({insightsAdmin:false});
 assert.equal(await disclosure.read('fixture-10',reportInput.periodEnd),null);
 console.log('PASS: fixed weekly disclosure, distinct roles, immutable report and client denial');
 // Load official social rules only inside the isolated emulator.
 const official=readFileSync(new URL('../firestore.rules',import.meta.url),'utf8');
 const denyAll=readFileSync(new URL('../firestore.insights-demo.rules',import.meta.url),'utf8');
 async function rules(source){
  const response=await fetch('http://'+storeHost+'/emulator/v1/projects/'+project+':securityRules',{method:'PUT',body:JSON.stringify({rules:{files:[{content:source}]}})});
  assert.ok(response.ok,await response.text());
 }
 const officialEnabled=official.replace(/return (true|false); \/\/ AGE_ACCESS_SWITCH/,'return true; // AGE_ACCESS_SWITCH');
 assert.match(officialEnabled,/return true; \/\/ AGE_ACCESS_SWITCH/);
 const root=db.doc('artifacts/hubbyhub-98c71');
 const ageConfig=root.collection('ageAccessConfig').doc('rollout');
 const grant=root.collection('ageAccessGrants').doc('fixture-10');
 const closed=root.collection('closedAccounts').doc('fixture-10');
 const gate=createDemoSocialGate({
  projectId:project,emulatorHost:storeHost,
  verifyAppCheck:async token=>token==='fixture-app-check',
  verifyIdentity:async token=>{
   try{const decoded=await auth.verifyIdToken(token,true);const member=await auth.getUser(decoded.uid);return {uid:decoded.uid,emailVerified:decoded.email_verified===true&&member.emailVerified,active:!member.disabled};}catch{return null;}
  }
 });
 const reader=createDemoGatedReportReader({gate,disclosure});
 const fresh=cred(await signIn('fixture-10@example.test'));
 const body={periodEnd:'2026-12-13'};
 try{
  await rules(officialEnabled);
  await ageConfig.set({mode:'off'});
  assert.deepEqual(await gate(fresh),{uid:'fixture-10'});
  assert.equal((await reader(fresh,body)).status,404);
  await policy('fixture-10').update({insightsAdmin:true});
  assert.equal((await reader(fresh,body)).status,200);
  await ageConfig.set({mode:'all'});
  assert.equal((await reader(fresh,body)).status,403);
  const checkedAt=Date.now()-2000;
  await grant.set({issuer:'kai-live',ageBand:'18+',checkedAt,validUntil:checkedAt+DAY});
  assert.equal((await reader(fresh,body)).status,200);
  await grant.set({issuer:'kai-live',ageBand:'18+',checkedAt:checkedAt-2*DAY,validUntil:checkedAt-DAY});
  assert.equal((await reader(fresh,body)).status,403);
  await ageConfig.set({mode:'off'});
  await rules(officialEnabled.replace(/return false; \/\/ AGE_TRANSITION_SWITCH/,'return true; // AGE_TRANSITION_SWITCH'));
  assert.equal((await reader(fresh,body)).status,403);
  await rules(officialEnabled);

  const controlRef=db.doc('insightsFixtureControl/rollout');
  const control=createDemoControl({db,projectId:project,emulatorHost:storeHost});
  const operations=createDemoOperations({control,gate,store,readReport:reader,now:()=>first+2*DAY});
  await policy('fixture-10').update({socialAllowed:true});
  assert.equal((await operations.record(fresh,{})).status,403);
  assert.equal((await operations.report(fresh,body)).status,403);
  await controlRef.set({environment:'synthetic',enabled:true,record:true,read:false});
  assert.equal((await operations.record(fresh,{})).status,204);
  assert.equal((await operations.report(fresh,body)).status,403);
  await controlRef.update({read:true});
  assert.equal((await operations.report(fresh,body)).status,200);
  await controlRef.update({enabled:false});
  assert.equal((await operations.record(fresh,{})).status,403);
  assert.equal((await operations.report(fresh,body)).status,403);
  await controlRef.update({enabled:true});
  await closed.set({blockedAt:new Date()});
  assert.equal((await operations.record(fresh,{})).status,403);
  assert.equal((await operations.report(fresh,body)).status,403);
  console.log('PASS: operational control and social admission for synthetic record/report');

  assert.equal((await reader(fresh,body)).status,403);
  await clientDenied(b,'GET','insightsFixtureReleases/2026-12-13');
  console.log('PASS: official social rules probe, age grant, transition and closed account');
 }finally{await rules(denyAll);}


}finally{
 await db.terminate();await deleteApp(app);
}
