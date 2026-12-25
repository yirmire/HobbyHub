import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createFoundersStore} from '../experiments/founders/store.mjs';
const project=process.env.GCLOUD_PROJECT;
assert.equal(project,'demo-hobbyhub-founders');assert.match(process.env.FIRESTORE_EMULATOR_HOST||'',/^127\.0\.0\.1:\d+$/);
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const {initializeApp,deleteApp}=require('firebase-admin/app');
const {getFirestore}=require('firebase-admin/firestore');
const app=initializeApp({projectId:project}),db=getFirestore(app);
const excluded=new Set(),operator='fixture-999';
const store=createFoundersStore({db,project,operators:[operator],eligible:async uid=>!excluded.has(uid)});
try{
 assert.throws(()=>createFoundersStore({db,project:'production',operators:[operator],eligible:()=>true}));
 assert.equal(await store.invite('fixture-1','fixture-2'),false);
 assert.equal(await store.grant(operator,'fixture-1'),false);
 const ids=Array.from({length:51},(_,i)=>'fixture-'+(i+1));
 for(const uid of ids){
  assert.equal(await store.invite(operator,uid),true);
  assert.equal(await store.accept(uid,{visible:true}),false);
  assert.equal(await store.accept(uid,{}),true);
 }
 // Sequential base and concurrent contention for remaining slots.
 for(const uid of ids.slice(0,48))assert.equal(await store.grant(operator,uid),true);
 const granted=await Promise.all(ids.slice(48).map(uid=>store.grant(operator,uid)));
 assert.equal(granted.filter(Boolean).length,2);
 assert.equal((await db.doc('foundersFixture/counter').get()).data().issued,50);
 assert.equal(await store.grant(operator,ids[0]),true);
 assert.deepEqual(await store.projection(ids[0]),{});
 assert.equal(await store.visibility(ids[0],{visible:true}),true);
 assert.deepEqual(await store.projection(ids[0]),{founder:true});
 excluded.add(ids[0]);assert.deepEqual(await store.projection(ids[0]),{});
 assert.equal(await store.visibility(ids[0],{visible:false}),true);
 excluded.delete(ids[0]);assert.deepEqual(await store.projection(ids[0]),{});
 assert.equal(await store.revoke(operator,ids[0]),true);
 assert.equal(await store.visibility(ids[0],{visible:true}),false);
 assert.equal(await store.grant(operator,ids[48+granted.indexOf(false)]),false);
 assert.equal((await db.doc('foundersFixture/counter').get()).data().issued,50);
 const res=await fetch('http://'+process.env.FIRESTORE_EMULATOR_HOST+'/v1/projects/'+project+'/databases/(default)/documents/foundersFixture/counter');
 assert.equal(res.status,403);
 console.log('PASS: Admin SDK real, 50 historical slots, concurrent grants, opt-in, revoke, client denial; no real members.');
}finally{await db.terminate();await deleteApp(app);}
