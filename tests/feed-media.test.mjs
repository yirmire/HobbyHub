import test from 'node:test';
import assert from 'node:assert/strict';
import {createFixtureMediaDelivery,FIXTURE_LIMIT} from '../experiments/media-security/delivery.mjs';
const path='feedPublic/fixture-author/posts/fixture-post-01/media/image/assets/fixture-asset-01';
const meta={version:1,contentType:'image/png'};
const file={...meta,bytes:new Uint8Array([1,2,3])};
test('Authorized fixture media is delivered without cache; request path and metadata are rechecked',async()=>{
 const calls=[];
 const deliver=createFixtureMediaDelivery({readAuthorizedMetadata:async(p,t)=>{calls.push([p,t]);return meta;},readFixtureObject:async(p,v,limit)=>{assert.equal(p,path);assert.equal(v,1);assert.equal(limit,FIXTURE_LIMIT);return file;}});
 const out=await deliver({path,token:'fixture-token'});
 assert.equal(out.status,200);assert.equal(out.headers['Cache-Control'],'private, no-store');assert.equal(out.headers['X-Content-Type-Options'],'nosniff');
 assert.equal(out.headers['Content-Type'],'image/png');assert.deepEqual(out.body,file.bytes);assert.notEqual(out.body,file.bytes);
 assert.deepEqual(calls,[[path,'fixture-token'],[path,'fixture-token']]);
});
test('Denied access never reads bytes; revocation or replacement during read never delivers bytes',async()=>{
 for(const revoked of [true,false]){
  let reads=0;
  const deliver=createFixtureMediaDelivery({readAuthorizedMetadata:async()=>++reads===1?meta:revoked?null:{...meta,version:2},readFixtureObject:async()=>file});
  const out=await deliver({path,token:'fixture-token'});assert.equal(out.status,404);assert.equal(out.body,null);
 }
 let objects=0;
 const deliver=createFixtureMediaDelivery({readAuthorizedMetadata:async()=>null,readFixtureObject:async()=>{objects++;return file;}});
 assert.equal((await deliver({path,token:'fixture-token'})).status,404);assert.equal(objects,0);
 assert.equal((await deliver({path:path+'/../other',token:'fixture-token'})).status,404);
 assert.equal((await deliver({path,token:''})).status,404);
});
test('Invalid MIME, version, size and backend failures are denied uniformly',async()=>{
 for(const object of [{...file,contentType:'text/html'},{...file,version:2},{...file,bytes:new Uint8Array(FIXTURE_LIMIT+1)},null]){
  const deliver=createFixtureMediaDelivery({readAuthorizedMetadata:async()=>meta,readFixtureObject:async()=>object});
  const out=await deliver({path,token:'fixture-token'});assert.equal(out.status,404);assert.equal(out.body,null);
 }
 const deliver=createFixtureMediaDelivery({readAuthorizedMetadata:async()=>{throw Error('fixture');},readFixtureObject:async()=>file});
 assert.equal((await deliver({path,token:'fixture-token'})).status,404);
});
