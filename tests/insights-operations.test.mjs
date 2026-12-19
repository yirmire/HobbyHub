import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoControl,createDemoOperations} from '../experiments/insights/demo-operations.mjs';
const projectId='demo-hobbyhub-insights';
test('control defaults off and requires explicit independent flags',async()=>{
 let config=null;
 const db={projectId,doc:path=>{assert.equal(path,'insightsFixtureControl/rollout');return {get:async()=>({exists:config!==null,data:()=>config})};}};
 const control=createDemoControl({db,projectId,emulatorHost:'127.0.0.1:8080'});
 assert.equal(await control('record'),false);
 config={environment:'synthetic',enabled:true,record:true,read:false};
 assert.equal(await control('record'),true);assert.equal(await control('read'),false);assert.equal(await control('other'),false);
 config.enabled='true';assert.equal(await control('record'),false);
 assert.throws(()=>createDemoControl({db,projectId:'prod',emulatorHost:'127.0.0.1:8080'}));
});
test('no collection if disabled, unauthorized or client provides identity',async()=>{
 let enabled=false,uid='fixture-1',writes=0;
 const ops=createDemoOperations({control:async()=>enabled,gate:async()=>uid?{uid}:null,store:{record:async(id)=>{assert.equal(id,'fixture-1');writes++;return true;}},readReport:async()=>({status:200}),now:()=>123});
 assert.equal((await ops.record({},{})).status,403);assert.equal(writes,0);
 enabled=true;uid=null;assert.equal((await ops.record({},{})).status,403);
 uid='fixture-1';assert.equal((await ops.record({},{uid:'fixture-2'})).status,400);
 assert.equal((await ops.record({},{})).status,204);assert.equal(writes,1);
});
test('report withheld if control revoked during read or storage errors',async()=>{
 let enabled=true;
 const ops=createDemoOperations({control:async()=>enabled,gate:async()=>({uid:'fixture-1'}),store:{record:async()=>{throw Error('failure');}},readReport:async()=>{enabled=false;return {status:200,report:{}};}});
 assert.deepEqual(await ops.report({},{}),{status:403});
 enabled=true;assert.equal((await ops.record({},{})).status,503);
});
