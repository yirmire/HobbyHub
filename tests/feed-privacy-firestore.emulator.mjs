import assert from 'node:assert/strict';
import {createSecureFeed,compare} from '../experiments/secure-feed/aggregate.mjs';
import {createRequire} from 'node:module';
const project='demo-hobbyhub-feed-privacy';
assert.equal(process.env.GCLOUD_PROJECT,project);
for(const env of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST'])assert.match(process.env[env]||'',/^127\.0\.0\.1:\d+$/);
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const {initializeApp,deleteApp}=require('firebase-admin/app');
const {getFirestore}=require('firebase-admin/firestore');
const app=initializeApp({projectId:project}),db=getFirestore(app);
const root='http://'+process.env.FIRESTORE_EMULATOR_HOST+'/v1/projects/'+project+'/databases/(default)/documents';
const authRoot='http://'+process.env.FIREBASE_AUTH_EMULATOR_HOST+'/identitytoolkit.googleapis.com/v1';
async function fixture(label){
 const response=await fetch(authRoot+'/accounts:signUp?key=fixture-api-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:label+'@example.test',password:'fixture-password-123',returnSecureToken:true})});
 assert.equal(response.status,200);
 const {idToken,localId}=await response.json();assert.ok(idToken&&localId);
 return {id:localId,token:idToken};
}
const grant=()=>({active:true,adultVerified:true,validUntil:Date.now()+3600000});
const account=id=>db.doc('feedAccounts/'+id);
const member=(group,id)=>db.doc('feedMemberships/'+group+'/members/'+id);
const block=(viewer,author)=>account(viewer).collection('blocks').doc(author);
async function request(path,actor,method='GET',body){
 return fetch(root+path,{method,headers:{'Content-Type':'application/json',...(actor?{Authorization:'Bearer '+actor.token}:{})},...(body?{body:JSON.stringify(body)}:{})});
}
async function status(path,actor,want,method='GET',body){
 const r=await request(path,actor,method,body);
 assert.equal(r.status,want,method+' '+path+' expected '+want+' got '+r.status+' '+(r.status===want?'':await r.text()));
 return r;
}
function query(collection,limit=12,allDescendants=false){
 return {structuredQuery:{from:[{collectionId:collection,allDescendants}],orderBy:[{field:{fieldPath:'createdAt'},direction:'DESCENDING'},{field:{fieldPath:'__name__'},direction:'DESCENDING'}],...(limit===null?{}:{limit})}};
}
try{
 const viewer=await fixture('viewer'),author=await fixture('author'),outsider=await fixture('outsider'),unverified=await fixture('unverified'),expired=await fixture('expired'),closed=await fixture('closed');
 await Promise.all([viewer,author,outsider].map(a=>account(a.id).set(grant())));
 await account(unverified.id).set({...grant(),adultVerified:false});
 await account(expired.id).set({...grant(),validUntil:Date.now()-1000});
 await account(closed.id).set({...grant(),active:false});
 await member('fixture-group',viewer.id).set({active:true});
 const pub='/feedPublic/'+author.id,group='/feedGroups/fixture-group/authors/'+author.id;
 const batch=db.batch();
 for(let i=0;i<13;i++){
   const id='fixture-post-'+String(i).padStart(2,'0');
   batch.set(db.doc(pub.slice(1)+'/posts/'+id),{createdAt:1000+i,content:'Fixture public '+i});
   batch.set(db.doc(group.slice(1)+'/posts/'+id),{createdAt:1000+i,content:'Fixture group '+i});
 }
 await batch.commit();
 const p=pub+'/posts/fixture-post-00',g=group+'/posts/fixture-post-00';
 await status(p,null,403);await status(g,null,403);
 for(const actor of [unverified,expired,closed])await status(p,actor,403);
 await status(p,viewer,200);await status(g,viewer,200);await status(g,outsider,403);
 const result=await status(pub+':runQuery',viewer,200,'POST',query('posts'));
 assert.equal((await result.json()).filter(x=>x.document).length,12);
 const groupResult=await status(group+':runQuery',viewer,200,'POST',query('posts'));
 assert.equal((await groupResult.json()).filter(x=>x.document).length,12);
 await status(group+':runQuery',outsider,403,'POST',query('posts'));
 await status(pub+':runQuery',viewer,403,'POST',query('posts',13));
 await status(pub+':runQuery',viewer,403,'POST',query('posts',null));
 await status(':runQuery',viewer,403,'POST',query('posts',12,true));
 await status('/feedAccounts/'+viewer.id,viewer,403);
 await status(p,viewer,403,'PATCH',{fields:{content:{stringValue:'forged'}}});
 await status(p,author,403,'DELETE');
 // Exercise aggregation with actual authenticated REST requests, not Admin reads.
 const scopes=[pub.slice(1),group.slice(1),'feedPublic/'+outsider.id];
 await db.doc(scopes[2]+'/posts/fixture-post-00').set({createdAt:1012,content:'Fixture third author'});
 const calls=[];
 const secure=createSecureFeed({readPage:async({scope,cursor,limit})=>{
   calls.push(scope);
   const payload=query('posts',limit);
   if(cursor)payload.structuredQuery.startAt={before:false,values:[{integerValue:String(cursor.createdAt)},{referenceValue:'projects/'+project+'/databases/(default)/documents/'+cursor.path}]};
   const response=await request('/'+scope+':runQuery',viewer,'POST',payload);
   if(!response.ok)throw Error('Unavailable');
   return (await response.json()).filter(x=>x.document).map(({document})=>({path:document.name.split('/documents/')[1],createdAt:Number(document.fields.createdAt.integerValue),content:document.fields.content.stringValue}));
 }});
 secure.reset(scopes);const merged=[];
 for(let i=0;i<3;i++){assert.equal(await secure.next(),true);merged.push(...secure.snapshot().rows);}
 assert.equal(merged.length,27);assert.equal(new Set(merged.map(x=>x.path)).size,27);
 assert.deepEqual(merged,[...merged].sort(compare));assert.equal(secure.snapshot().done,true);assert.equal(calls.length,9);
 secure.reset(scopes);assert.equal(await secure.next(),true);
 await block(viewer.id,author.id).set({});
 assert.equal(await secure.next(),false);assert.equal(secure.snapshot().error,true);assert.deepEqual(secure.snapshot().rows,[]);
 secure.invalidate();

 await status(p,viewer,403);await status(g,viewer,403);await status(pub+':runQuery',viewer,403,'POST',query('posts'));
 await block(viewer.id,author.id).delete();
 await block(author.id,viewer.id).set({});
 await status(p,viewer,403);await status(group+':runQuery',viewer,403,'POST',query('posts'));
 await block(author.id,viewer.id).delete();
 await status(p,viewer,200);
 await member('fixture-group',viewer.id).update({active:false});
 await status(g,viewer,403);await status(group+':runQuery',viewer,403,'POST',query('posts'));
 await status(p,viewer,200);
 await account(author.id).update({active:false});await status(p,viewer,403);
 await account(author.id).update({active:true});await account(viewer.id).update({validUntil:Date.now()-1000});
 await status(p,viewer,403);await status(pub+':runQuery',viewer,403,'POST',query('posts'));
 console.log('PASS: Auth emulator ID tokens, server-enforced scoped get/list, <=12, membership, bilateral blocking, expiry, closure, denial of writes and cross-scope queries.');
}finally{await db.terminate();await deleteApp(app);}
