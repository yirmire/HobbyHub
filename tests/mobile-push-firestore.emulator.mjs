import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {createMobilePushSender} from '../functions/mobile-push.mjs';
import {createPushTestStore} from '../functions/push-test.mjs';
import {loadPushAgeAccess} from '../functions/age-access-policy.mjs';
const project=process.env.GCLOUD_PROJECT;
assert.equal(project,'demo-hobbyhub-push');
assert.match(process.env.FIRESTORE_EMULATOR_HOST||'',/^127\.0\.0\.1:\d+$/);
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const {initializeApp,deleteApp}=require('firebase-admin/app');
const {getFirestore,Timestamp}=require('firebase-admin/firestore');
const app=initializeApp({projectId:project}),db=getFirestore(app);
const doc=path=>db.doc('artifacts/hubbyhub-98c71/'+path);
const token='fixture-push-token-not-real-'.repeat(3),id=createHash('sha256').update(token).digest('hex');
const at=Date.now();
const grant={issuer:'kai-live',ageBand:'18+',checkedAt:at-1000,validUntil:at-1000+86400000};
try{
 await Promise.all([
  doc('dm_threads/fixture-thread').set({participants:['sender','peer']}),
  doc('public/data/groups/fixture-group').set({members:['sender','peer']}),
  doc('mobilePushDevices/'+id).set({uid:'peer',token,updatedAt:Timestamp.fromMillis(at-1000)}),
  doc('ageAccessConfig/rollout').set({mode:'all'}),
  doc('ageAccessGrants/sender').set(grant),
  doc('ageAccessGrants/peer').set(grant)
 ]);
 const gate=await loadPushAgeAccess(db,'hubbyhub-98c71',true);
 assert.equal(await gate('peer'),true);assert.equal(await gate('outsider'),false);
 const sent=[],reports=[];
 const send=createMobilePushSender(db,{sendEachForMulticast:async payload=>{sent.push(payload);return {responses:payload.tokens.map(()=>({success:true}))};}},'hubbyhub-98c71',{ageAccessEnabled:()=>true,report:summary=>reports.push(summary)});
 const direct={kind:'direct',actor:'sender',threadId:'fixture-thread',tag:'direct-test'};
 await send(direct);
 assert.deepEqual(sent[0].tokens,[token]);assert.equal(reports[0].accepted,1);
 await doc('public/data/members/peer/notificationSettings/main').set({pushDirect:false});
 await send(direct);assert.equal(sent.length,1);
 await send({kind:'group',actor:'sender',groupId:'fixture-group',tag:'group-test'});assert.equal(sent.length,2);
 await doc('public/data/members/peer/blocked/sender').set({});
 await send({kind:'group',actor:'sender',groupId:'fixture-group',tag:'group-test'});assert.equal(sent.length,2);
 const store=createPushTestStore(db,'hubbyhub-98c71');
 assert.equal((await store.claim('outsider',id,at)).status,'unavailable');
 assert.equal((await store.claim('peer',id,at)).status,'ready');
 assert.equal((await store.claim('peer',id,at+1)).status,'limited');
 assert.equal(await store.stillAllowed('peer',id,token,at),true);
 await doc('closedAccounts/peer').set({});
 assert.equal(await store.stillAllowed('peer',id,token,at),false);
 const newGate=await loadPushAgeAccess(db,'hubbyhub-98c71',true);
 assert.equal(await newGate('peer'),false);
 console.log('PASS: Admin SDK real, Firestore demo, envio FCM simulado, opt-out, bloqueio, prova etária e diagnóstico transacional.');
}finally{await db.terminate();await deleteApp(app);}
