// Firestore rehearsal, read-only transaction; never reads production or touches objects.
import {MAX_BATCH,validId} from './audit.mjs';
export const DEMO_PROJECT='demo-hobbyhub-data-governance';
export function createInventoryReader({db,project,documentId}){
 if(project!==DEMO_PROJECT||db?.projectId!==project||!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||'')||typeof documentId!=='function')throw Error('Isolated emulator required');
 return async ({limit,cursor,at})=>{
  if(limit!==MAX_BATCH||(cursor!==null&&!validId(cursor))||!Number.isSafeInteger(at)||at<0)throw Error('Invalid inventory request');
  return db.runTransaction(async tx=>{
   let query=db.collection('inventoryFixture').orderBy(documentId());
   if(cursor)query=query.startAfter(cursor);
   const snapshot=await tx.get(query.limit(limit));
   if(!snapshot.docs.every(d=>validId(d.id)))throw Error('Invalid fixture inventory');
   if(!snapshot.docs.length)return [];
   const evidence=await tx.getAll(...snapshot.docs.map(d=>db.collection('evidenceFixture').doc(d.id)));
   return snapshot.docs.map((d,i)=>({record:{...d.data(),id:d.id},evidence:evidence[i].exists?{...evidence[i].data(),checkedAt:at}:null}));
  },{readOnly:true});
 };
}
