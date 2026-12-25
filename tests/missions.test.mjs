import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/\binit\(\);\s*$/,'');
function context(){
 const ctx=vm.createContext({console,Date,URL,URLSearchParams,TextEncoder,Blob,setTimeout,clearTimeout,navigator:{},localStorage:{getItem:()=>null,setItem:()=>{}},window:{addEventListener:()=>{},scrollTo:()=>{},scrollY:0,location:new URL('https://example.test/')},document:{addEventListener:()=>{},getElementById:()=>null}});
 vm.runInContext(source,ctx,{timeout:2000});return code=>vm.runInContext(code,ctx);
}
test('Missions adapt to profile and only use loaded, unmuted own groups',()=>{
 const run=context();assert.equal(run('renderMissions()'),'');
 run("state.user={uid:'fixture'};state.profile={name:'Fixture'};state.tab='home'");
 assert.equal(run('missionSuggestions()[0].key'),'interests');
 run("state.profile.hobbies=['Arte'];state.groups=[{id:'a',members:['fixture'],createdBy:'blocked'},{id:'b',members:['fixture']},{id:'c',members:['fixture']}];state.blockedIds=['blocked'];state.mutedCommunityIds=new Set(['b']);state.groupsLoaded=true;");
 assert.equal(run('missionSuggestions()[0].key'),'discover');
 run('state.homeBlocksLoaded=true');
 assert.equal(run('missionSuggestions()[0].target'),'c');
 const html=run('renderMissions()');assert.match(html,/Não registramos a conclusão/);assert.doesNotMatch(html,/data-id="a"|data-id="b"/);
});
test('Mission group and reading shortcuts revalidate stale or forged actions',async()=>{
 const run=context();
 run("state.user={uid:'fixture'};state.profile={name:'Fixture',hobbies:['Arte']};state.tab='home';state.groupsLoaded=true;state.homeBlocksLoaded=true;state.groups=[{id:'own',members:['fixture']},{id:'other',members:['other']}];openModal=name=>{state.modal=name};setTab=tab=>{state.tab=tab};");
 await run("onAction({dataset:{action:'mission-open',value:'community',id:'other'}})");assert.equal(run('state.selectedGroup')??null,null);
 await run("onAction({dataset:{action:'mission-open',value:'community',id:'own'}})");assert.equal(run('state.selectedGroup'),'own');assert.equal(run('state.modal'),'group-detail');
 run("state.modal=null;state.mutedCommunityIds.add('own')");
 await run("onAction({dataset:{action:'mission-open',value:'community',id:'own'}})");assert.equal(run('state.modal'),null);
 await run("onAction({dataset:{action:'mission-open',value:'read',id:''}})");assert.equal(run('state.tab'),'explore');assert.equal(run('state.exploreView'),'posts');
});
