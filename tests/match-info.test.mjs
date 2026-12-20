import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
function context(){
 const source=readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/\binit\(\);\s*$/,'');
 const ctx=vm.createContext({console,Date,URL,URLSearchParams,TextEncoder,Blob,setTimeout,clearTimeout,navigator:{},localStorage:{getItem:()=>null,setItem:()=>{}},window:{addEventListener:()=>{},scrollTo:()=>{},scrollY:0,location:new URL('https://example.test/')},document:{addEventListener:()=>{},getElementById:()=>null}});
 vm.runInContext(source,ctx,{timeout:2000});return code=>vm.runInContext(code,ctx);
}
test('Match is informational, signed-in only, never claims live results',async()=>{
 const run=context();assert.equal(run('renderMatchIntro()'),'');
 run("state.user={uid:'me'};state.profile={name:'Teste',hobbies:['Arte']};state.tab='explore';state.exploreView='people';openModal=name=>{state.modal=name;}");
 assert.match(run('renderMatchIntro()'),/EM PREPARAÇÃO/);
 assert.match(run('renderMatchInfo()'),/Nenhum perfil foi selecionado/);
 await run("onAction({dataset:{action:'match-info'}})");assert.equal(run('state.modal'),'match-info');
 await run("onAction({dataset:{action:'send-feedback'}})");assert.equal(run('state.modal'),'product-feedback');
});
test('existing Explore and sidebar suppress own known blocked profiles',()=>{
 const run=context();run("state.user={uid:'me'};state.profile={name:'Teste',hobbies:['Arte']};state.members=[{uid:'blocked',name:'Bloqueado teste',hobbies:['Arte']},{uid:'visible',name:'Visível teste',hobbies:['Arte']}];state.blockedIds=['blocked'];state.homeBlocksLoaded=true;");
 for(const render of ['renderExplore()','renderRight()']){
  const html=run(render);assert.doesNotMatch(html,/Bloqueado teste/);assert.match(html,/Visível teste/);
 }
 run('state.homeBlocksLoaded=false');assert.doesNotMatch(run('renderRight()'),/Visível teste/);
});
