import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createFixtureMediaDelivery} from '../experiments/media-security/delivery.mjs';
const project='demo-hobbyhub-feed-media';
assert.equal(process.env.GCLOUD_PROJECT,project);
for(const env of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST'])assert.match(process.env[env]||'',/^127\.0\.0\.1:\d+$/);
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const {initializeApp,deleteApp}=require('firebase-admin/app');
const {getFirestore}=require('firebase-admin/firestore');
const app=initializeApp({projectId:project}),db=getFirestore(app);
const root='http://'+process.env.FIRESTORE_EMULATOR_HOST+'/v1/projects/'+project+'/databases/(default)/documents';
const authRoot='http://'+process.env.FIREBASE_AUTH_EMULATOR_HOST+'/identitytoolkit.googleapis.com/v1';
async function fixture(label){
 const r=await fetch(authRoot+'/accounts:signUp?key=fixture-api-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:label+'@example.test',password:'fixture-password-123',returnSecureToken:true})});
 assert.equal(r.status,200);const {idToken,localId}=await r.json();return {id:localId,token:idToken};
}
const account=id=>db.doc('feedAccounts/'+id);
const member=(group,id)=>db.doc('feedMemberships/'+group+'/members/'+id);
const block=(a,b)=>account(a).collection('blocks').doc(b);
async function request(path,token,method='GET',body){
 return fetch(root+'/'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
}
async function expect(path,actor,status,method='GET',body){
 const r=await request(path,actor?.token,method,body);
 assert.equal(r.status,status,method+' '+path+' '+(r.status===status?'':await r.text()));return r;
}
const query=(collection,limit)=>({structuredQuery:{from:[{collectionId:collection}],limit}});
try{
 const [viewer,author,commenter,outsider]=await Promise.all(['viewer','author','commenter','outsider'].map(fixture));
 await Promise.all([viewer,author,commenter,outsider].map(a=>account(a.id).set({active:true,adultVerified:true,validUntil:Date.now()+3600000})));
 const group='fixture-group';await member(group,viewer.id).set({active:true});
 const parents=['feedPublic/'+author.id+'/posts/fixture-post-01','feedGroups/'+group+'/authors/'+author.id+'/posts/fixture-post-01'];
 const media={image:'fixture-asset-01',video:'fixture-asset-02',audio:'fixture-asset-03'};
 const types={image:'image/png',video:'video/mp4',audio:'audio/ogg'};
 const objects=new Map();
 for(const parent of parents){
  await db.doc(parent).set({createdAt:1000,content:'Fixture parent',media});
  await db.doc(parent+'/commentsBy/'+commenter.id+'/items/fixture-comment').set({text:'Fixture comment'});
  for(const [kind,id] of Object.entries(media)){
   const path=parent+'/media/'+kind+'/assets/'+id,meta={version:1,contentType:types[kind]};
   await db.doc(path).set(meta);objects.set(path,{...meta,bytes:new Uint8Array([1,2,3])});
  }
 }
 const [pub,restricted]=parents;
 const comment=p=>p+'/commentsBy/'+commenter.id+'/items/fixture-comment';
 const image=p=>p+'/media/image/assets/fixture-asset-01';
 const deliver=createFixtureMediaDelivery({readAuthorizedMetadata:async(path,token)=>{
  const r=await request(path,token);
  if(!r.ok)return null;
  const {fields}=await r.json();return {version:Number(fields.version.integerValue),contentType:fields.contentType.stringValue};
 },readFixtureObject:async path=>objects.get(path)});
 for(const parent of parents){
  await expect(comment(parent),null,403);await expect(comment(parent),viewer,200);
  await expect(parent+'/commentsBy/'+commenter.id+':runQuery',viewer,200,'POST',query('items',12));
  await expect(parent+'/commentsBy/'+commenter.id+':runQuery',viewer,403,'POST',query('items',13));
  for(const [kind,id] of Object.entries(media)){
   const path=parent+'/media/'+kind+'/assets/'+id;
   await expect(path,viewer,200);
   const out=await deliver({path,token:viewer.token});assert.equal(out.status,200);assert.equal(out.headers['Cache-Control'],'private, no-store');
   await expect(path,author,403,'PATCH',{fields:{version:{integerValue:'2'}}});
  }
  await expect(parent+'/media/image:runQuery',viewer,403,'POST',query('assets',12));
  await expect(comment(parent),viewer,403,'DELETE');
 }
 await expect(comment(restricted),outsider,403);assert.equal((await deliver({path:image(restricted),token:outsider.token})).status,404);
 await block(commenter.id,viewer.id).set({});await expect(comment(pub),viewer,403);await expect(comment(restricted),viewer,403);
 await block(commenter.id,viewer.id).delete();
 await block(viewer.id,author.id).set({});await expect(comment(pub),viewer,403);assert.equal((await deliver({path:image(pub),token:viewer.token})).status,404);
 await block(viewer.id,author.id).delete();
 // Block introduced between object read and delivery: the second metadata read must deny.
 const revoking=createFixtureMediaDelivery({readAuthorizedMetadata:async(path,token)=>{
  const r=await request(path,token);if(!r.ok)return null;
  const {fields}=await r.json();return {version:Number(fields.version.integerValue),contentType:fields.contentType.stringValue};
 },readFixtureObject:async path=>{await block(author.id,viewer.id).set({});return objects.get(path);}});
 assert.equal((await revoking({path:image(pub),token:viewer.token})).status,404);
 await block(author.id,viewer.id).delete();
 await member(group,viewer.id).update({active:false});await expect(comment(restricted),viewer,403);assert.equal((await deliver({path:image(restricted),token:viewer.token})).status,404);
 // A leftover metadata document must not authorize an unlinked or deleted parent.
 await db.doc(pub).update({'media.image':'fixture-asset-99'});
 await expect(image(pub),viewer,403);assert.equal((await deliver({path:image(pub),token:viewer.token})).status,404);
 await db.doc(pub).delete();await expect(comment(pub),viewer,403);
 await expect(pub+'/media/video/assets/fixture-asset-02',viewer,403);
 console.log('PASS: parent-bound comments and media metadata, bilateral blocks, membership, unlinked and orphan assets, denied writes, authorization recheck during fixture byte delivery.');
}finally{await db.terminate();await deleteApp(app);}
