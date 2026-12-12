import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {createEnrollmentTestService,accountFromAdminRecord} from '../functions/age-enrollment-test.mjs';

// Refuse every non-loopback or non-demo project before initializing SDKs.
const {FIRESTORE_EMULATOR_HOST:storeHost,FIREBASE_AUTH_EMULATOR_HOST:authHost,GCLOUD_PROJECT:projectId}=process.env;
assert.match(storeHost||'',/^127\.0\.0\.1:\d+$/);
assert.match(authHost||'',/^127\.0\.0\.1:\d+$/);
assert.match(projectId||'',/^demo-/);
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const {initializeApp,deleteApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore}=require('firebase-admin/firestore');
const app=initializeApp({projectId},'enrollment-rehearsal');
const auth=getAuth(app),db=getFirestore(app);
const root=db.collection('ageEnrollmentRehearsal').doc(randomUUID());
const config=root.collection('configuration').doc('schedule');
const entries=root.collection('entries');
const closures=root.collection('closures');
const store={environment:'transition-enrollment-test',transaction:fn=>db.runTransaction(transaction=>fn({
  readPlan:async()=>(await transaction.get(config)).data(),
  isClosed:async uid=>(await transaction.get(closures.doc(uid))).exists,
  readEnrollment:async uid=>(await transaction.get(entries.doc(uid))).data(),
  createEnrollment:(uid,data)=>transaction.create(entries.doc(uid),data)
}))};
const readAccount=uid=>auth.getUser(uid);
try{
  const adult=await auth.createUser({email:randomUUID()+'@example.test',emailVerified:true});
  // Admin metadata is formatted to whole seconds. Separate fixture creation
  // times so the cutoff has one account on each side.
  await new Promise(resolve=>setTimeout(resolve,1600));
  const newer=await auth.createUser({email:randomUUID()+'@example.test',emailVerified:true});
  const unverified=await auth.createUser({email:randomUUID()+'@example.test',emailVerified:false});
  const olderTime=accountFromAdminRecord(await readAccount(adult.uid),adult.uid).createdAt;
  const cutoff=accountFromAdminRecord(await readAccount(newer.uid),newer.uid).createdAt;
  assert.ok(olderTime<cutoff);
  const day=86400000;
  let now=Date.now()+2000,enabled=false;
  await config.set({environment:'transition-enrollment-test',mode:'scheduled',planId:'emulator-plan',
    noticeAt:olderTime-1000,newAccountAt:cutoff,existingDeadline:cutoff+day});
  const enroll=createEnrollmentTestService({store,readAccount,now:()=>now,enabled:()=>enabled});
  assert.equal((await enroll(newer.uid,'ensure')).state,'off');
  assert.equal((await entries.get()).size,0);
  enabled=true;
  assert.equal((await enroll(adult.uid,'ensure')).state,'grace');
  assert.equal((await entries.get()).size,0);
  assert.equal((await enroll(unverified.uid,'ensure')).state,'confirm-email');
  assert.equal((await entries.get()).size,0);
  // Firestore transactions contend on one UID; only one registration can exist.
  const concurrent=await Promise.all(Array.from({length:4},()=>enroll(newer.uid,'ensure')));
  assert.ok(concurrent.every(r=>r.previewOnly&&r.required&&r.enrolled));
  assert.equal((await entries.get()).size,1);
  const stored=(await entries.doc(newer.uid).get()).data();
  assert.equal(stored.state,'awaiting-age');
  assert.equal(stored.source,'automatic');
  assert.equal(Object.hasOwn(stored,'grant'),false);
  now=cutoff+day;
  await closures.doc(adult.uid).set({closed:true});
  assert.equal((await enroll(adult.uid,'ensure')).state,'support-only');
  assert.equal((await entries.get()).size,1);
  await config.set({environment:'transition-enrollment-test',mode:'off'});
  assert.equal((await enroll(newer.uid,'ensure')).state,'off');
  assert.deepEqual((await entries.doc(newer.uid).get()).data(),stored);
  console.log('Enrollment rehearsal: real emulator metadata, grace window, email check, concurrent transaction, closure and disabled switch verified.');
}finally{await deleteApp(app);}
