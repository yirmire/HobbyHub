import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgeOperationsSnapshot,ageOperationsHandler} from '../age-operations/service.mjs';
function db(databaseId,queries){
 return {databaseId,collection:()=>({doc:()=>({collection:name=>{
  const query=(filter=[])=>({where:(...f)=>query(f),limit:n=>{assert.equal(n,100001);return {count:()=>({get:async()=>{queries.push([name,filter]);return {data:()=>({count:filter.length?1:2})}}})}}});
  return query();
 }})})};
}
test('isolated snapshot uses seven aggregate queries and caches/coalesces them',async()=>{
 const queries=[];let now=10000;
 const snapshot=createAgeOperationsSnapshot(db('hobbyhub-age-live',queries),db('hobbyhub-age-enrollment',queries),{now:()=>now});
 const [a,b]=await Promise.all([snapshot(),snapshot()]);
 assert.equal(a,b);assert.equal(queries.length,7);assert.deepEqual(a,{asOf:10000,total:2,verified:1,pending:1,notConfirmed:1,valid:1,expired:1,enrolled:2,capped:false});
 assert.equal(await snapshot(),a);now+=60000;assert.notEqual(await snapshot(),a);assert.equal(queries.length,14);
 assert.throws(()=>createAgeOperationsSnapshot(db('(default)',queries),db('hobbyhub-age-enrollment',queries)));
});
function request({method='POST',token='allowed',app='valid',body={action:'summary'}}={}){
 return {method,body,get:key=>key.toLowerCase()==='authorization'?(token?'Bearer '+token:''):key==='X-Firebase-AppCheck'?app:''};
}
async function call(handler,req){
 const result={headers:{}};
 const res={set:(k,v)=>{result.headers[k]=v;return res},status:n=>{result.status=n;return res},json:body=>{result.body=body;return result}};
 await handler(req,res);return result;
}
test('authorization precedes all queries; no raw data or client queries',async()=>{
 let reads=0;
 const handler=ageOperationsHandler({authorize:async(t,a)=>t==='allowed'&&a==='valid',snapshot:async()=>{reads++;return {asOf:100,total:2,verified:1,pending:0,notConfirmed:0,valid:1,expired:0,enrolled:0,capped:false,referenceId:'sensitive'}}});
 for(const [req,status] of [[request({method:'GET'}),405],[request({token:''}),401],[request({app:''}),403],[request({token:'other'}),403],[request({app:'bad'}),403],[request({body:{action:'summary',uid:'other'}}),400],[request({body:{action:'approve'}}),400]]){
  const r=await call(handler,req);assert.equal(r.status,status);assert.equal(r.headers['Cache-Control'],'private, no-store');
 }
 assert.equal(reads,0);
 assert.deepEqual((await call(handler,request({body:{action:'access'}}))).body,{authorized:true});assert.equal(reads,0);
 const r=await call(handler,request());assert.equal(r.status,200);assert.equal(reads,1);assert.equal(Object.hasOwn(r.body,'referenceId'),false);
});
test('invalid or failed aggregates never appear as zero or leak errors',async()=>{
 for(const snapshot of [async()=>({total:0}),async()=>{throw Error('internal sensitive error');}]){
  const r=await call(ageOperationsHandler({authorize:async()=>true,snapshot}),request());
  assert.equal(r.status,503);assert.deepEqual(r.body,{error:'unavailable'});
 }
});
