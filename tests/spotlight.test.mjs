import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/\binit\(\);\s*$/,'');
function context(){
 const ctx=vm.createContext({console,Date,URL,URLSearchParams,TextEncoder,Blob,setTimeout,clearTimeout,navigator:{},localStorage:{getItem:()=>null,setItem:()=>{}},window:{addEventListener:()=>{},scrollTo:()=>{},scrollY:0,location:new URL('https://example.test/')},document:{addEventListener:()=>{},getElementById:()=>null}});
 vm.runInContext(source,ctx,{timeout:2000});return code=>vm.runInContext(code,ctx);
}
function fixture(run){
 run(`state.user={uid:'viewer'};state.profile={name:'Fixture',hobbies:['Arte']};state.tab='explore';state.exploreView='posts';state.search='';state.postSearchHobby='';state.postSearchGroup='';state.blockedIds=['blocked'];state.homeBlocksLoaded=true;
 const fixturePost=(id,userId,hobby,createdAt,extra={})=>({id,userId,hobby,createdAt,content:'<texto> '+id,userName:'Autor '+userId,...extra});
 const t=Date.now();state.posts=[fixturePost('general','g','Leitura',t-1,{likes:Array(100).fill('x')}),fixturePost('art','a','Arte',t-100),fixturePost('duplicate','a','Arte',t-200),fixturePost('art2','b','arte',t-300),fixturePost('blocked','blocked','Arte',t),fixturePost('own','viewer','Arte',t),fixturePost('group','c','Arte',t,{groupId:'private'}),fixturePost('recap','d','Arte',t,{eventRecapId:'event'}),fixturePost('future','e','Arte',t+86400000),fixturePost('old','f','Arte',t-15*86400000),fixturePost('empty','h','Arte',t,{content:' '})];`);
}
test('Spotlight selects recent general-feed text, interests and distinct authors, not likes',()=>{
 const run=context();assert.equal(run('renderSpotlight()'),'');fixture(run);
 assert.equal(run("spotlightSuggestions().map(x=>x.post.id).join(',')"),'art,art2,general');
 const html=run('renderSpotlight()');assert.match(html,/&lt;texto&gt;/);assert.match(html,/Não são uma seleção revisada/);
 assert.doesNotMatch(html,/data-id="(?:group|recap|blocked|own|future|old|duplicate)"/);
 run("state.search='arte'");assert.equal(run('renderSpotlight()'),'');
 run("state.search='';state.postSearchHobby='arte'");assert.equal(run('renderSpotlight()'),'');
 run("state.postSearchHobby='';state.homeBlocksLoaded=false");assert.equal(run('renderSpotlight()'),'');
});
test('Spotlight click rejects forged, stale and blocked selections',async()=>{
 const run=context();fixture(run);run("openComments=id=>{state.selectedPost=id;};");
 await run("onAction({dataset:{action:'spotlight-open',id:'group'}})");assert.equal(run('state.selectedPost')??null,null);
 await run("onAction({dataset:{action:'spotlight-open',id:'art'}})");assert.equal(run('state.selectedPost'),'art');
 run("state.selectedPost=null;state.blockedIds.push('a')");
 await run("onAction({dataset:{action:'spotlight-open',id:'art'}})");assert.equal(run('state.selectedPost'),null);
});
