import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {auditBatch,DAY} from '../experiments/data-governance/audit.mjs';
import {createInventoryReader,DEMO_PROJECT} from '../experiments/data-governance/firestore-demo.mjs';
const project=process.env.GCLOUD_PROJECT;
assert.equal(project,DEMO_PROJECT);assert.match(process.env.FIRESTORE_EMULATOR_HOST||'',/^127\.0\.0\.1:\d+$/);
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const {initializeApp,deleteApp}=require('firebase-admin/app');
const {getFirestore,FieldPath}=require('firebase-admin/firestore');
const app=initializeApp({projectId:project}),db=getFirestore(app);
const id=i=>'fixture-asset-'+String(i).padStart(6,'0'),inventory=i=>db.collection('inventoryFixture').doc(id(i)),evidence=i=>db.collection('evidenceFixture').doc(id(i));
const at=20*DAY,generation='10000000000000001';
try{
 assert.throws(()=>createInventoryReader({db,project:'production',documentId:()=>FieldPath.documentId()}));
 const reader=createInventoryReader({db,project,documentId:()=>FieldPath.documentId()});
 const batch=db.batch();
 for(let i=0;i<23;i++){
  batch.set(inventory(i),{kind:'image',generation,bytes:100,createdAt:i===4?at-DAY:0});
  if(i!==3)batch.set(evidence(i),{generation,complete:true,references:i===1?1:0,holds:i===2?1:0,retainedUntil:0});
 }
 await batch.commit();
 const first=await auditBatch({at,readBatch:reader});
 assert.equal(first.counts.observe,16);assert.equal(first.counts.linked,1);assert.equal(first.counts.retained,1);assert.equal(first.counts['review-required'],1);assert.equal(first.counts.grace,1);
 assert.equal(first.candidates.length,0);assert.equal(first.nextCursor,id(19));
 const tail=await auditBatch({at,readBatch:reader,cursor:first.nextCursor});assert.equal(tail.counts.observe,3);assert.equal(tail.nextCursor,null);
 // Relinking, a new report hold and a replacement generation invalidate observations.
 await evidence(0).update({references:1});await evidence(5).update({holds:1});
 await inventory(6).update({generation:'10000000000000002'});await evidence(6).update({generation:'10000000000000002'});
 const second=await auditBatch({at:at+DAY,readBatch:reader,previous:first.observations});
 assert.equal(second.counts['candidate-for-review'],13);assert.equal(second.potentialBytes,1300);
 for(const i of [0,1,2,3,4,5,6])assert.equal(second.candidates.some(x=>x.id===id(i)),false);
 assert.equal((await db.collection('inventoryFixture').get()).size,23);assert.equal((await db.collection('evidenceFixture').get()).size,22);
 const denied=await fetch('http://'+process.env.FIRESTORE_EMULATOR_HOST+'/v1/projects/'+project+'/databases/(default)/documents/inventoryFixture/'+id(7));
 assert.equal(denied.status,403);
 console.log('PASS: bounded read-only audit, two observations, generation mismatch, relink, retention, missing evidence, no deletions, client denial.');
}finally{await db.terminate();await deleteApp(app);}
