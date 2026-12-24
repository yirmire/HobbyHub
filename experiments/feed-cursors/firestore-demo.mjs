// Guarded Admin SDK rehearsal: synthetic fixtures only, no production import or endpoint.
import {PAGE_SIZE,validScope,validCursor,validRow} from './pager.mjs';
export const DEMO_PROJECT='demo-hobbyhub-feed-cursors';
export function createFirestoreCursorReader({db,project,documentId}){
 if(project!==DEMO_PROJECT||db?.projectId!==project||!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||'')||typeof documentId!=='function')throw Error('Isolated emulator required');
 return async function readPage({scope,cursor=null,limit}){
   if(!validScope(scope)||!validCursor(cursor)||limit!==PAGE_SIZE)throw Error('Invalid fixture page');
   let query=db.collection('feedFixture').doc(scope).collection('posts').orderBy('createdAt','desc').orderBy(documentId(),'desc');
   if(cursor)query=query.startAfter(cursor.createdAt,cursor.id);
   const snapshot=await query.limit(limit).get();
   const rows=snapshot.docs.map(doc=>({id:doc.id,createdAt:doc.data().createdAt,content:doc.data().content}));
   if(!rows.every(validRow))throw Error('Invalid fixture data');
   return rows;
 };
}
