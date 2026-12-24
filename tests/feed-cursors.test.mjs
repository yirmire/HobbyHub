import test from 'node:test';
import assert from 'node:assert/strict';
import {createCursorPager,PAGE_SIZE,compareRows} from '../experiments/feed-cursors/pager.mjs';
const fixture=(i,createdAt=1000)=>({id:'fixture-post-'+String(i).padStart(6,'0'),createdAt,content:'Fixture '+i});
test('Stable ordering, ties, page size, cursor, deletions and explicit refresh',async()=>{
 let data=Array.from({length:25},(_,i)=>fixture(i,1000+Math.floor(i/4))).sort(compareRows);
 const calls=[];
 const pager=createCursorPager({readPage:async request=>{calls.push(request);return data.filter(row=>!request.cursor||compareRows(request.cursor,row)<0).slice(0,request.limit);}});
 pager.reset('fixture-1');assert.equal(await pager.next(),true);
 assert.equal(pager.snapshot().rows.length,12);const last=pager.snapshot().rows.at(-1);
 data=data.filter(row=>row.id!==last.id);pager.remove(last.id);
 data.unshift(fixture(99,2000));
 assert.equal(await pager.next(),true);assert.deepEqual(calls[1].cursor,{id:last.id,createdAt:last.createdAt});
 assert.equal(await pager.next(),true);assert.equal(pager.snapshot().exhausted,true);
 assert.equal(pager.snapshot().rows.length,24);assert.equal(await pager.next(),false);
 assert.equal(pager.snapshot().rows.some(row=>row.id===fixture(99).id),false);
 pager.reset('fixture-1');await pager.next();assert.equal(pager.snapshot().rows[0].id,fixture(99).id);
 assert.ok(calls.every(call=>call.limit===PAGE_SIZE));
});
test('Concurrent requests, stale success and stale errors do not cross a reset or account',async()=>{
 const waits=[];
 const pager=createCursorPager({readPage:request=>new Promise((resolve,reject)=>waits.push({request,resolve,reject}))});
 pager.reset('fixture-1');const a=pager.next();assert.equal(await pager.next(),false);assert.equal(waits.length,1);
 pager.reset('fixture-2');const b=pager.next();waits[0].resolve([fixture(1)]);assert.equal(await a,false);
 assert.equal(pager.snapshot().loading,true);assert.deepEqual(pager.snapshot().rows,[]);
 waits[1].resolve([fixture(2)]);assert.equal(await b,true);assert.equal(pager.snapshot().rows[0].id,fixture(2).id);
 pager.reset('fixture-1');const c=pager.next();pager.reset();waits[2].reject(Error('stale'));assert.equal(await c,false);
 assert.deepEqual(pager.snapshot(),{scope:null,rows:[],loading:false,exhausted:false,error:false});
});
test('Failed page preserves cursor, retries without advancing and rejects malformed or unordered results',async()=>{
 let fail=true;const requests=[];
 const pager=createCursorPager({readPage:async request=>{requests.push(request);if(fail)throw Error('offline');return [fixture(1),fixture(2)];}});
 pager.reset('fixture-1');assert.equal(await pager.next(),false);assert.equal(pager.snapshot().error,true);
 fail=false;assert.equal(await pager.next(),false);assert.equal(pager.snapshot().rows.length,0);
 assert.equal(requests[0].cursor,null);assert.equal(requests[1].cursor,null);
 assert.throws(()=>pager.reset('production'));
});
