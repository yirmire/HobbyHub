// Maintenance for a dedicated synthetic emulator. Never attach to production.
import {DEMO_PROJECT} from './demo-store.mjs';
export async function purgeFixtureMember({db,projectId,emulatorHost,documentId},uid) {
 if(projectId!==DEMO_PROJECT||db?.projectId!==DEMO_PROJECT||!/^127\.0\.0\.1:[0-9]{1,5}$/.test(emulatorHost??'')||typeof uid!=='string'||!/^fixture-[0-9]{1,6}$/.test(uid)||!documentId)throw Error('Demo only');
 // Revoke eligibility before enumerating; no policy recreation during purge.
 await db.doc('insightsFixturePolicies/'+uid).delete();
 const query=db.collection('insightsFixtureDaily').orderBy(documentId).startAt(uid+'_').endBefore(uid+String.fromCharCode(96)).limit(100);
 let deleted=0;
 for(let page=0;page<100;page++){
  const result=await query.get();
  if(result.empty)return {deleted};
  const batch=db.batch();
  for(const doc of result.docs){
   if(!doc.id.startsWith(uid+'_'))throw Error('Unexpected record');
   batch.delete(doc.ref);
  }
  await batch.commit();deleted+=result.size;
 }
 throw Error('Purge incomplete; retry in demo');
}
