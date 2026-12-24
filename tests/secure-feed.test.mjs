import test from 'node:test';
import assert from 'node:assert/strict';
import {createSecureFeed,compare,MAX_SCOPES,MAX_PAGES} from '../experiments/secure-feed/aggregate.mjs';
const a='feedPublic/authorA',b='feedGroups/groupA/authors/authorB';
const row=(scope,i,t=1000+i)=>({path:scope+'/posts/fixture-post-'+String(i).padStart(2,'0'),createdAt:t,content:'Fixture '+i});
test('Merges chronological scopes without dropping unconsumed rows; checks all scopes on each page',async()=>{
 const data=new Map([[a,Array.from({length:13},(_,i)=>row(a,i))],[b,Array.from({length:13},(_,i)=>row(b,i))]]);
 const calls=[];
 const feed=createSecureFeed({readPage:async r=>{calls.push(r);return data.get(r.scope).filter(x=>!r.cursor||compare(r.cursor,x)<0).sort(compare).slice(0,r.limit);}});
 feed.reset([a,b]);const seen=[];
 for(let i=0;i<3;i++){assert.equal(await feed.next(),true);seen.push(...feed.snapshot().rows);}
 assert.deepEqual(seen,[...data.values()].flat().sort(compare));assert.equal(feed.snapshot().done,true);
 assert.equal(calls.length,6);assert.ok(calls.every(x=>x.limit===12));assert.equal(await feed.next(),false);
});
test('Denial clears current page and requires explicit refresh; no partial result',async()=>{
 let deny=false;const feed=createSecureFeed({readPage:async({scope,cursor})=>{if(deny&&scope===b)throw Error('denied');return Array.from({length:13},(_,i)=>row(scope,i)).filter(x=>!cursor||compare(cursor,x)<0).sort(compare).slice(0,12);}});
 feed.reset([a,b]);await feed.next();assert.equal(feed.snapshot().rows.length,12);
 deny=true;assert.equal(await feed.next(),false);assert.deepEqual(feed.snapshot().rows,[]);assert.equal(feed.snapshot().error,true);assert.equal(await feed.next(),false);
 feed.reset([a]);assert.equal(await feed.next(),true);
});
test('Concurrent requests and stale responses are discarded on invalidation',async()=>{
 let finish;const feed=createSecureFeed({readPage:()=>new Promise(resolve=>{finish=resolve;})});
 feed.reset([a]);const pending=feed.next();assert.equal(await feed.next(),false);
 feed.invalidate();finish([row(a,1)]);assert.equal(await pending,false);assert.deepEqual(feed.snapshot().rows,[]);
 assert.throws(()=>feed.reset([a,a]));assert.throws(()=>feed.reset(['production']));
 assert.throws(()=>feed.reset(Array.from({length:MAX_SCOPES+1},(_,i)=>'feedPublic/a'+i)));
});
test('Rejects wrong scope and out-of-order data; caps total pages',async()=>{
 const wrong=createSecureFeed({readPage:async()=>[row(b,1)]});wrong.reset([a]);assert.equal(await wrong.next(),false);
 let i=1000;const feed=createSecureFeed({readPage:async({scope})=>Array.from({length:12},()=>row(scope,i,i--))});
 feed.reset([a]);for(let j=0;j<MAX_PAGES;j++)assert.equal(await feed.next(),true);
 assert.equal(feed.snapshot().done,true);assert.equal(await feed.next(),false);
});
