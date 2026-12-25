import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/\binit\(\);\s*$/,'');
function context(){
 const ctx=vm.createContext({console,Date,URL,URLSearchParams,TextEncoder,Blob,setTimeout,clearTimeout,navigator:{},localStorage:{getItem:()=>null,setItem:()=>{}},window:{addEventListener:()=>{},scrollTo:()=>{},scrollY:0,location:new URL('https://example.test/')},document:{addEventListener:()=>{},getElementById:()=>null}});
 vm.runInContext(source,ctx,{timeout:2000});return code=>vm.runInContext(code,ctx);
}
function fixture(run,n=150){
 run(`state.user={uid:'viewer'};state.profile={name:'Fixture',hobbies:['Arte'],location:'Brasil'};state.tab='home';state.feed='all';state.topic='Todos';state.search='';state.modal=null;render=()=>{};
 state.posts=Array.from({length:${n}},(_,i)=>({id:'post-'+i,userId:'author',userName:'Pessoa',content:'Conteúdo '+i,hobby:i%2?'Arte':'Música',location:'Brasil',createdAt:Date.now()-i*1000,likes:[]}));`);
}
test('Feed renders twelve cards, keeps original order and cap, and expands only on demand',async()=>{
 const run=context();fixture(run);
 assert.equal(run('filteredPosts().length'),120);
 const initial=run('renderHomeFeed()');assert.equal((initial.match(/class="card post"/g)||[]).length,12);
 assert.match(initial,/Exibindo 12 de 120/);assert.doesNotMatch(initial,/data-id="post-12"/);
 await run("onAction({dataset:{action:'home-feed-more'}})");
 const second=run('renderHomeFeed()');assert.equal((second.match(/class="card post"/g)||[]).length,24);
 assert.ok(second.indexOf('data-id="post-0"')<second.indexOf('data-id="post-12"'));
 assert.ok(Buffer.byteLength(initial)<Buffer.byteLength(second));
 for(let i=0;i<15;i++)await run("onAction({dataset:{action:'home-feed-more'}})");
 assert.equal(run('homeFeedLimit()'),120);assert.doesNotMatch(run('renderHomeFeed()'),/data-action="home-feed-more"/);
 console.log('Synthetic feed card count: 12 initial / 120 maximum; markup '+Buffer.byteLength(initial)+' / '+Buffer.byteLength(run('renderHomeFeed()'))+' bytes; no network measurement');
});
test('Feed window resets across filters and account scope; rejects modal and other tabs',async()=>{
 const run=context();fixture(run,25);
 await run("onAction({dataset:{action:'home-feed-more'}})");assert.equal(run('homeFeedLimit()'),24);
 await run("onAction({dataset:{action:'topic',topic:'Arte'}})");assert.equal(run('homeFeedLimit()'),12);assert.equal(run('filteredPosts().length'),12);
 await run("onAction({dataset:{action:'topic',topic:'Todos'}})");
 await run("onAction({dataset:{action:'home-feed-more'}})");assert.equal(run('homeFeedLimit()'),24);
 run("state.user={uid:'other'}");assert.equal(run('homeFeedLimit()'),12);
 run("state.modal='comments'");await run("onAction({dataset:{action:'home-feed-more'}})");assert.equal(run('homeFeedLimit()'),12);
 run("state.modal=null;state.tab='explore'");await run("onAction({dataset:{action:'home-feed-more'}})");assert.equal(run('homeFeedLimit()'),12);
 run("state.tab='home';state.search='Conteúdo 1'");assert.equal(run('homeFeedLimit()'),12);
});
